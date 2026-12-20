import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { BookingService, SlotTakenError } from '../booking/booking.service';
import { Client } from '../clients/entities/client.entity';
import { formatWhen } from '../common/format-when';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappApiClient } from '../whatsapp/whatsapp-api.client';
import {
  InboundContext,
  InboundMessage,
  PRIORITY_CONVERSATION,
  WhatsappInbound,
} from '../whatsapp/whatsapp-inbound';
import { ConversationStore } from './conversation.store';
import {
  ConversationState,
  ConversationStep,
  WhatsappConversation,
} from './entities/whatsapp-conversation.entity';

export const IDLE_MS = 30 * 60_000;
export const HANDOFF_MS = 24 * 3_600_000;
const PER_PAGE = 9; // + the "more" row = Meta's 10-row list limit
const DAYS_AHEAD = 14;
const REPROMPT = 'Escolha uma das opções abaixo 👇';

type Input =
  | { kind: 'reply'; id: string }
  | { kind: 'text'; body: string }
  | { kind: 'other' };

interface Turn {
  auth: { phoneNumberId: string; accessToken: string };
  to: string;
  org: Organization;
  conv: WhatsappConversation;
  state: ConversationState;
}

// Reply ids encode the step they belong to: a reply from an older list is stale.
const STEP_OF_PREFIX: Record<string, ConversationStep> = {
  menu: 'menu',
  svc: 'service',
  pro: 'professional',
  day: 'day',
  slot: 'slot',
  confirm: 'confirm',
  apt: 'appointments',
  ap: 'appointment',
};
function stepOf(id: string): ConversationStep | undefined {
  const [prefix, kind] = id.split(':');
  if (prefix === 'more') {
    const MORE: Record<string, ConversationStep> = {
      svcs: 'service',
      pros: 'professional',
      days: 'day',
      slots: 'slot',
    };
    return MORE[kind];
  }
  return STEP_OF_PREFIX[prefix];
}
const arg = (id: string) => id.slice(id.indexOf(':') + 1);

const cut = (s: string, max: number) =>
  s.length > max ? `${s.slice(0, max - 1)}…` : s;
const joinLines = (...lines: (string | false | null | undefined)[]) =>
  lines.filter(Boolean).join('\n');
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
// 'YYYY-MM-DD' is already the clinic's local date.
const dayTitle = (date: string) => {
  const [, m, d] = date.split('-');
  return `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${d}/${m}`;
};
const timeTitle = (start: Date, timeZone: string) =>
  formatWhen(start, timeZone).time;

function page<T>(items: T[], n: number) {
  const last = Math.max(0, Math.ceil(items.length / PER_PAGE) - 1);
  const index = Math.min(Math.max(0, n), last);
  return {
    index,
    items: items.slice(index * PER_PAGE, (index + 1) * PER_PAGE),
    hasMore: index < last,
  };
}

@Injectable()
export class ConversationService implements OnModuleInit {
  constructor(
    private readonly inbound: WhatsappInbound,
    private readonly store: ConversationStore,
    private readonly booking: BookingService,
    private readonly api: WhatsappApiClient,
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    @InjectRepository(Client)
    private readonly clients: Repository<Client>,
    @InjectRepository(WhatsappConversation)
    private readonly conversations: Repository<WhatsappConversation>,
  ) {}

  onModuleInit() {
    this.inbound.registerMessageHandler(
      (ctx, m) => this.onMessage(ctx, m),
      PRIORITY_CONVERSATION,
    );
  }

  // The webhook only resolves clinics with an active connection, so every
  // message that reaches this handler is ours: `true`, except booking off.
  async onMessage(ctx: InboundContext, m: InboundMessage): Promise<boolean> {
    const org = await this.orgs.findOne({ where: { id: ctx.organizationId } });
    // Booking off: the bot stays silent (reminder replies still run first).
    if (org?.settings?.whatsappBooking !== true) return false;
    return this.store.withConversation(org.id, m.from, async (conv) => {
      // Meta re-delivers: the same message must not run twice.
      if (conv.lastMessageId === m.id) return true;
      conv.lastMessageId = m.id;
      const now = Date.now();
      if (conv.handoffUntil && conv.handoffUntil.getTime() > now) return true;
      conv.handoffUntil = null;

      const idle =
        !conv.state || now - new Date(conv.updatedAt).getTime() > IDLE_MS;
      const t: Turn = {
        auth: {
          phoneNumberId: ctx.phoneNumberId,
          accessToken: ctx.accessToken,
        },
        to: m.from,
        org,
        conv,
        state: conv.state ?? { step: 'menu' },
      };
      try {
        if (idle) await this.menu(t);
        else await this.step(t, toInput(m));
      } catch (err) {
        // A service/professional/appointment that is not ours (or gone): start over.
        if (!(err instanceof NotFoundException)) throw err;
        await this.menu(t, 'Algo mudou por aqui. Vamos recomeçar.');
      }
      return true;
    });
  }

  // ---- clinic endpoints ------------------------------------------------

  async list(organizationId: string, handoffOnly: boolean) {
    const rows = await this.conversations.find({
      where: {
        organizationId,
        ...(handoffOnly && { handoffUntil: MoreThan(new Date()) }),
      },
      order: { updatedAt: 'DESC' },
      take: 100,
    });
    const clients = rows.length
      ? await this.clients.find({
          where: {
            organization: { id: organizationId },
            waId: In(rows.map((r) => r.waId)),
          },
        })
      : [];
    return rows.map((r) => ({
      waId: r.waId,
      clientName: clients.find((c) => c.waId === r.waId)?.name ?? null,
      handoffUntil: r.handoffUntil,
      updatedAt: r.updatedAt,
    }));
  }

  // false: no such conversation in this clinic.
  async release(organizationId: string, waId: string) {
    const known = await this.conversations.exists({
      where: { organizationId, waId },
    });
    if (!known) return false;
    await this.store.withConversation(organizationId, waId, (conv) => {
      conv.handoffUntil = null;
      conv.state = null;
      return Promise.resolve();
    });
    return true;
  }

  // ---- steps -------------------------------------------------------------

  private async step(t: Turn, input: Input) {
    const s = t.state;
    if (s.step === 'name') return this.onName(t, input);
    if (input.kind !== 'reply' || stepOf(input.id) !== s.step) {
      return this.show(t, REPROMPT);
    }
    const { id } = input;
    switch (s.step) {
      case 'menu':
        return this.onMenu(t, id);
      case 'service':
        if (id.startsWith('more:')) return this.turnPage(t, id);
        return this.onService(t, arg(id));
      case 'professional':
        if (id.startsWith('more:')) return this.turnPage(t, id);
        return this.onProfessional(t, arg(id));
      case 'day':
        return this.onDay(t, id);
      case 'slot':
        return this.onSlot(t, id);
      case 'confirm':
        return this.onConfirm(t, arg(id));
      case 'appointments':
        return this.onAppointment(t, arg(id));
      case 'appointment':
        return this.onAppointmentAction(t, arg(id));
    }
  }

  private async onMenu(t: Turn, id: string) {
    if (id === 'menu:mine') return this.showMine(t);
    if (id === 'menu:human') return this.handoff(t);
    if (id === 'menu:book' && (await this.bookingOffered(t.org))) {
      t.state = { step: 'service' };
      return this.show(t);
    }
    return this.show(t, REPROMPT);
  }

  private async onService(t: Turn, serviceId: string) {
    const service = (await this.booking.listServices(t.org.id)).find(
      (s) => s.id === serviceId,
    );
    if (!service) return this.show(t, REPROMPT);
    const pros = await this.booking.listProfessionals(t.org.id, service.id);
    t.state = {
      step: 'professional',
      serviceId: service.id,
      serviceName: service.name,
    };
    if (pros.length === 1) return this.pickProfessional(t, pros[0]);
    return this.show(t);
  }

  private async onProfessional(t: Turn, choice: string) {
    const pros = await this.booking.listProfessionals(
      t.org.id,
      t.state.serviceId!,
    );
    if (choice === 'any' && pros.length > 1) {
      t.state.professionalId = 'any';
      t.state.professionalName = 'Qualquer um';
      return this.pickDay(t);
    }
    const pro = pros.find((p) => p.id === choice);
    if (!pro) return this.show(t, REPROMPT);
    return this.pickProfessional(t, pro);
  }

  private pickProfessional(t: Turn, pro: { id: string; name: string }) {
    t.state.professionalId = pro.id;
    t.state.professionalName = pro.name;
    return this.pickDay(t);
  }

  private pickDay(t: Turn) {
    t.state.step = 'day';
    t.state.page = 0;
    return this.show(t);
  }

  private async onDay(t: Turn, id: string) {
    if (id.startsWith('more:')) return this.turnPage(t, id);
    const date = arg(id);
    const days = await this.days(t);
    if (!days.includes(date)) return this.show(t, REPROMPT);
    Object.assign(t.state, { step: 'slot', date, page: 0 });
    return this.show(t);
  }

  private async onSlot(t: Turn, id: string) {
    if (id.startsWith('more:')) return this.turnPage(t, id);
    const [iso, professionalId] = arg(id).split('|');
    const slots = await this.slots(t);
    const slot = slots.find(
      (x) =>
        x.start.toISOString() === iso && x.professionalId === professionalId,
    );
    // Gone since the list was sent (or never offered): same as losing the race.
    if (!slot) return this.slotTaken(t);

    const pros = await this.booking.listProfessionals(
      t.org.id,
      t.state.serviceId!,
    );
    Object.assign(t.state, {
      slotIso: iso,
      slotProfessionalId: slot.professionalId,
      professionalName: pros.find((p) => p.id === slot.professionalId)?.name,
    });
    const client = await this.booking.findOrCreateClientByPhone(t.org.id, t.to);
    if (!client) {
      t.state.step = 'name';
      return this.show(t);
    }
    return this.askConfirm(t, client.id);
  }

  private async onName(t: Turn, input: Input) {
    const name = input.kind === 'text' ? input.body.trim() : '';
    if (name.length < 2 || name.length > 80) {
      return this.show(t, 'Não consegui entender o nome.');
    }
    const client = await this.booking.findOrCreateClientByPhone(
      t.org.id,
      t.to,
      name,
    );
    if (!client) return this.show(t, 'Não consegui entender o nome.');
    return this.askConfirm(t, client.id);
  }

  private askConfirm(t: Turn, clientId: string) {
    Object.assign(t.state, { step: 'confirm', clientId });
    return this.show(t);
  }

  private async onConfirm(t: Turn, answer: string) {
    const s = t.state;
    if (answer === 'no') {
      return this.menu(t, 'Tudo certo, nada foi marcado.');
    }
    if (answer !== 'yes') return this.show(t, REPROMPT);
    try {
      const a = await this.booking.book(t.org.id, {
        serviceId: s.serviceId!,
        professionalId: s.slotProfessionalId!,
        start: new Date(s.slotIso!),
        clientId: s.clientId!,
      });
      const { date, time } = formatWhen(a.startDate, t.org.timezone);
      await this.text(
        t,
        joinLines(
          'Consulta marcada ✅',
          `Serviço: ${a.service?.name ?? s.serviceName}`,
          `Data: ${date}`,
          `Horário: ${time}`,
          `Profissional: ${a.professional.name}`,
          `${t.org.name}${t.org.address ? ` - ${t.org.address}` : ''}`,
          'Para ver ou cancelar, mande uma mensagem e escolha "Meus agendamentos".',
        ),
      );
      t.conv.state = null;
    } catch (err) {
      if (!(err instanceof SlotTakenError)) throw err;
      return this.slotTaken(t);
    }
  }

  private slotTaken(t: Turn) {
    Object.assign(t.state, { step: 'slot', page: 0, clientId: undefined });
    return this.show(
      t,
      'Esse horário acabou de ser ocupado 😕\nEscolha outro:',
    );
  }

  // ---- my appointments / handoff ----------------------------------------

  private async showMine(t: Turn) {
    const client = await this.booking.findOrCreateClientByPhone(t.org.id, t.to);
    const next = client ? await this.booking.upcoming(t.org.id, client.id) : [];
    if (!client || !next.length) {
      return this.menu(t, 'Você não tem consultas marcadas.');
    }
    t.state = { step: 'appointments', clientId: client.id };
    return this.show(t);
  }

  private async onAppointment(t: Turn, appointmentId: string) {
    const next = await this.booking.upcoming(t.org.id, t.state.clientId!);
    if (!next.some((a) => a.id === appointmentId)) {
      return this.show(t, REPROMPT);
    }
    Object.assign(t.state, { step: 'appointment', appointmentId });
    return this.show(t);
  }

  private async onAppointmentAction(t: Turn, action: string) {
    if (action === 'back') return this.menu(t);
    if (action !== 'cancel') return this.show(t, REPROMPT);
    // cancel() only finds this client's own, still-future appointment.
    await this.booking.cancel(
      t.org.id,
      t.state.clientId!,
      t.state.appointmentId!,
    );
    await this.text(t, 'Sua consulta foi cancelada. A recepção foi avisada.');
    t.conv.state = null;
  }

  private async handoff(t: Turn) {
    const client = await this.booking.findOrCreateClientByPhone(t.org.id, t.to);
    t.conv.handoffUntil = new Date(Date.now() + HANDOFF_MS);
    await this.booking.notifyReception(
      t.org.id,
      'Cliente pediu atendimento pelo WhatsApp',
      [client && `Cliente: ${client.name}`, `Telefone: ${t.to}`].filter(
        (l): l is string => !!l,
      ),
    );
    await this.text(
      t,
      'Certo! A recepção vai responder por aqui assim que possível 🙂',
    );
    t.conv.state = null;
  }

  // ---- rendering ---------------------------------------------------------

  private async bookingOffered(org: Organization) {
    return (
      org.settings?.whatsappBooking === true &&
      (await this.booking.listServices(org.id)).length > 0
    );
  }

  private menu(t: Turn, prefix?: string): Promise<unknown> {
    t.state = { step: 'menu' };
    return this.show(t, prefix);
  }

  // Sends the prompt of the current step; every path ends in exactly one message.
  private async show(t: Turn, prefix?: string): Promise<unknown> {
    t.conv.state = t.state;
    const lead = prefix ? `${prefix}\n\n` : '';
    const s = t.state;
    const { auth, to } = t;
    switch (s.step) {
      case 'menu': {
        const buttons = [
          ...((await this.bookingOffered(t.org))
            ? [{ id: 'menu:book', title: 'Agendar consulta' }]
            : []),
          { id: 'menu:mine', title: 'Meus agendamentos' },
          { id: 'menu:human', title: 'Falar com a recepção' },
        ];
        const body = prefix
          ? `${lead}O que você deseja fazer?`
          : `Olá! Aqui é a ${t.org.name} 👋\nComo podemos ajudar?`;
        return this.api.sendButtons(auth, to, body, buttons);
      }
      case 'service': {
        const services = await this.booking.listServices(t.org.id);
        if (!services.length) {
          return this.menu(t, 'No momento não há serviços para agendar.');
        }
        const p = page(services, s.page ?? 0);
        s.page = p.index;
        return this.api.sendList(
          auth,
          to,
          `${lead}Qual serviço você quer agendar?`,
          'Ver serviços',
          [
            ...p.items.map((x) => ({
              id: `svc:${x.id}`,
              title: cut(x.name, 24),
              description: `${x.durationMin} min`,
            })),
            ...(p.hasMore
              ? [{ id: `more:svcs:${p.index + 1}`, title: 'Mais serviços' }]
              : []),
          ],
        );
      }
      case 'professional': {
        const pros = await this.booking.listProfessionals(
          t.org.id,
          s.serviceId!,
        );
        // "Qualquer um" goes first so it is always on the first page.
        const options = [
          ...(pros.length > 1 ? [{ id: 'pro:any', title: 'Qualquer um' }] : []),
          ...pros.map((x) => ({ id: `pro:${x.id}`, title: cut(x.name, 24) })),
        ];
        const p = page(options, s.page ?? 0);
        s.page = p.index;
        return this.api.sendList(
          auth,
          to,
          `${lead}Com quem você prefere?`,
          'Ver profissionais',
          [
            ...p.items,
            ...(p.hasMore
              ? [
                  {
                    id: `more:pros:${p.index + 1}`,
                    title: 'Mais profissionais',
                  },
                ]
              : []),
          ],
        );
      }
      case 'day': {
        const days = await this.days(t);
        if (!days.length) {
          return this.menu(t, 'Sem horários nos próximos 14 dias 😕');
        }
        const p = page(days, s.page ?? 0);
        s.page = p.index;
        return this.api.sendList(
          auth,
          to,
          `${lead}Qual dia fica melhor?`,
          'Ver dias',
          [
            ...p.items.map((d) => ({ id: `day:${d}`, title: dayTitle(d) })),
            ...(p.hasMore
              ? [{ id: `more:days:${p.index + 1}`, title: 'Mais dias' }]
              : []),
          ],
        );
      }
      case 'slot': {
        const slots = await this.slots(t);
        if (!slots.length) {
          Object.assign(s, { step: 'day', page: 0 });
          return this.show(t, 'Esse dia ficou sem horários.');
        }
        const p = page(slots, s.page ?? 0);
        s.page = p.index;
        return this.api.sendList(
          auth,
          to,
          `${lead}Qual horário? (${dayTitle(s.date!)})`,
          'Ver horários',
          [
            ...p.items.map((x) => ({
              id: `slot:${x.start.toISOString()}|${x.professionalId}`,
              title: timeTitle(x.start, t.org.timezone),
            })),
            ...(p.hasMore
              ? [{ id: `more:slots:${p.index + 1}`, title: 'Mais horários' }]
              : []),
          ],
        );
      }
      case 'name':
        return this.text(t, `${lead}Qual o seu nome completo?`);
      case 'confirm': {
        const { date, time } = formatWhen(new Date(s.slotIso!), t.org.timezone);
        return this.api.sendButtons(
          auth,
          to,
          joinLines(
            `${lead}Confirme sua consulta:`,
            `Serviço: ${s.serviceName}`,
            `Profissional: ${s.professionalName}`,
            `Data: ${date}`,
            `Horário: ${time}`,
            t.org.address && `Local: ${t.org.address}`,
          ),
          [
            { id: 'confirm:yes', title: 'Confirmar' },
            { id: 'confirm:no', title: 'Cancelar' },
          ],
        );
      }
      case 'appointments': {
        const next = (await this.booking.upcoming(t.org.id, s.clientId!)).slice(
          0,
          10,
        );
        if (!next.length)
          return this.menu(t, 'Você não tem consultas marcadas.');
        return this.api.sendList(
          auth,
          to,
          `${lead}Suas próximas consultas:`,
          'Ver consultas',
          next.map((a) => {
            const { time } = formatWhen(a.startDate, t.org.timezone);
            return {
              id: `apt:${a.id}`,
              title: cut(`${this.shortDate(a.startDate, t)} às ${time}`, 24),
              description: cut(
                [a.service?.name, a.professional?.name]
                  .filter(Boolean)
                  .join(' - '),
                72,
              ),
            };
          }),
        );
      }
      case 'appointment':
        return this.api.sendButtons(auth, to, `${lead}O que deseja fazer?`, [
          { id: 'ap:cancel', title: 'Cancelar consulta' },
          { id: 'ap:back', title: 'Voltar' },
        ]);
    }
  }

  private shortDate(d: Date, t: Turn) {
    return new Date(d).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      timeZone: t.org.timezone,
    });
  }

  private turnPage(t: Turn, id: string) {
    const n = Number(arg(id).split(':')[1]);
    t.state.page = Number.isInteger(n) ? n : 0;
    return this.show(t);
  }

  private days(t: Turn) {
    return this.booking.listDays(
      t.org.id,
      t.state.serviceId!,
      t.state.professionalId!,
      DAYS_AHEAD,
    );
  }

  private slots(t: Turn) {
    return this.booking.listSlots(
      t.org.id,
      t.state.serviceId!,
      t.state.professionalId!,
      t.state.date!,
    );
  }

  private text(t: Turn, body: string) {
    return this.api.sendText(t.auth, t.to, body);
  }
}

function toInput(m: InboundMessage): Input {
  if (m.type === 'text') return { kind: 'text', body: m.body };
  if (m.type === 'interactive') return { kind: 'reply', id: m.replyId };
  return { kind: 'other' };
}
