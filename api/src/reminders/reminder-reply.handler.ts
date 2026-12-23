import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CUSTOMER } from '../common/audit/audit';
import { In, Repository } from 'typeorm';
import { AppointmentsService } from '../appointments/appointments.service';
import { Appointment } from '../appointments/entities/appointment.entity';
import { BookingService } from '../booking/booking.service';
import { formatWhen } from '../common/format-when';
import { Client } from '../clients/entities/client.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappApiClient } from '../whatsapp/whatsapp-api.client';
import {
  InboundContext,
  InboundMessage,
  InboundStatus,
  PRIORITY_REMINDER_REPLY,
  WhatsappInbound,
} from '../whatsapp/whatsapp-inbound';
import { ReminderLog, ReminderStatus } from './entities/reminder-log.entity';
import { ACTIVE_STATUSES, ReminderService } from './reminder.service';

const plain = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const STOP_WORDS = ['sair', 'parar'];

// A status only moves forward (never lido -> entregue); falhou only before delivery.
const MOVES_FROM: Partial<Record<ReminderStatus, ReminderStatus[]>> = {
  enviado: ['enviando'],
  entregue: ['enviando', 'enviado'],
  lido: ['enviando', 'enviado', 'entregue'],
  falhou: ['enviando', 'enviado'],
};
const META_STATUS: Record<string, ReminderStatus> = {
  sent: 'enviado',
  delivered: 'entregue',
  read: 'lido',
  failed: 'falhou',
};

@Injectable()
export class ReminderReplyHandler implements OnModuleInit {
  private readonly logger = new Logger(ReminderReplyHandler.name);

  constructor(
    private readonly inbound: WhatsappInbound,
    @InjectRepository(ReminderLog)
    private readonly logs: Repository<ReminderLog>,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
    @InjectRepository(Client)
    private readonly clients: Repository<Client>,
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    private readonly reminders: ReminderService,
    private readonly appointmentsService: AppointmentsService,
    private readonly booking: BookingService,
    private readonly api: WhatsappApiClient,
  ) {}

  onModuleInit() {
    this.inbound.registerStatusHandler((ctx, s) => this.onStatus(ctx, s));
    this.inbound.registerMessageHandler(
      (ctx, m) => this.onMessage(ctx, m),
      PRIORITY_REMINDER_REPLY,
    );
  }

  async onStatus(ctx: InboundContext, status: InboundStatus) {
    const target = META_STATUS[status.status];
    if (!target) return;
    const e = status.errors?.[0];
    await this.logs.update(
      {
        providerMessageId: status.id,
        organizationId: ctx.organizationId,
        status: In(MOVES_FROM[target] ?? []),
      },
      {
        status: target,
        ...(target === 'falhou' && {
          error: (e?.message ?? e?.title ?? 'failed').slice(0, 500),
        }),
      },
    );
  }

  // true = handled (the conversation handler must not see it).
  async onMessage(ctx: InboundContext, m: InboundMessage): Promise<boolean> {
    if (m.type === 'text') {
      const word = plain(m.body).replace(/[.!\s]+$/, '');
      return STOP_WORDS.includes(word) ? this.optOut(ctx, m.from) : false;
    }
    const label =
      m.type === 'button'
        ? m.payload || m.text
        : m.type === 'interactive'
          ? m.replyId || m.title
          : '';
    const choice = plain(label);
    const action =
      choice === 'confirmar'
        ? 'confirmar'
        : choice === 'nao poderei ir'
          ? 'cancelar'
          : null;
    if (!action || !m.contextId) return false;

    const log = await this.logs.findOne({
      where: {
        providerMessageId: m.contextId,
        organizationId: ctx.organizationId,
        channel: 'whatsapp',
      },
    });
    if (!log) return false;

    const a = await this.appointments.findOne({
      where: {
        id: log.appointmentId,
        organization: { id: ctx.organizationId },
      },
      relations: ['professional', 'service'],
    });
    if (!a) return false;

    // Stale button: past, no longer active, or rescheduled since the reminder went out.
    if (
      !ACTIVE_STATUSES.includes(a.status) ||
      a.startDate.getTime() <= Date.now() ||
      a.startDate.getTime() !== log.appointmentStart.getTime()
    ) {
      await this.reply(
        ctx,
        m.from,
        `Esta consulta não pode mais ser alterada por aqui. Se precisar, fale com a ${a.organization.name}.`,
      );
      return true;
    }

    if (action === 'confirmar') {
      if (a.status === 'agendado') {
        await this.appointmentsService.updateStatus(
          a.id,
          ctx.organizationId,
          'confirmado',
        );
      }
      await this.reply(ctx, m.from, 'Consulta confirmada. Até lá!');
    } else {
      await this.appointmentsService.updateStatus(
        a.id,
        ctx.organizationId,
        'cancelado',
        { by: 'customer', actor: CUSTOMER },
      );
      const { date, time } = formatWhen(a.startDate, a.organization.timezone);
      await this.booking.notifyReception(
        ctx.organizationId,
        'Cliente cancelou pelo WhatsApp',
        [
          `Cliente: ${a.client.name} (${a.client.phone})`,
          `Serviço: ${a.service?.name ?? 'consulta'}`,
          `Data e hora: ${date} às ${time}`,
          `Profissional: ${a.professional.name}`,
        ],
      );
      await this.reply(
        ctx,
        m.from,
        `Tudo bem, sua consulta foi cancelada. Para remarcar, fale com a ${a.organization.name}.`,
      );
    }
    await this.logs.update(log.id, {
      status: 'respondido',
      response: action === 'confirmar' ? 'Confirmar' : 'Não poderei ir',
    });
    return true;
  }

  // Opt-out is recorded on the client's next appointment (log needs one); otherwise only the client flag.
  private async optOut(ctx: InboundContext, waId: string) {
    const client = await this.booking.findOrCreateClientByPhone(
      ctx.organizationId,
      waId,
    );
    const org = await this.orgs.findOne({ where: { id: ctx.organizationId } });
    if (client) {
      await this.clients.update(client.id, { whatsappOptOutAt: new Date() });
      const [next] = await this.booking.upcoming(ctx.organizationId, client.id);
      if (next) {
        await this.reminders.claim(
          {
            appointmentId: next.id,
            organizationId: ctx.organizationId,
            appointmentStart: next.startDate,
          },
          'whatsapp',
          'optout',
          'respondido',
          'SAIR',
        );
      } else {
        this.logger.log(
          `Opt-out of client ${client.id} (no appointment to log on)`,
        );
      }
    }
    await this.reply(
      ctx,
      waId,
      `Pronto, você não receberá mais mensagens automáticas da ${org?.name ?? 'clínica'}.`,
    );
    return true;
  }

  // The state change already happened: a failed courtesy reply must not undo or repeat it.
  private async reply(ctx: InboundContext, to: string, text: string) {
    try {
      await this.api.sendText(
        { phoneNumberId: ctx.phoneNumberId, accessToken: ctx.accessToken },
        to,
        text,
      );
    } catch (err) {
      this.logger.warn(
        `Reply failed: ${err instanceof Error ? err.message : err}`,
      );
    }
  }
}
