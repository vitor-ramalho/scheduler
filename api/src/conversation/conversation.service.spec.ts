import { NotFoundException } from '@nestjs/common';
import { SlotTakenError } from '../booking/booking.service';
import {
  normalizeMessage,
  PRIORITY_REMINDER_REPLY,
  WhatsappInbound,
} from '../whatsapp/whatsapp-inbound';
import { ConversationService } from './conversation.service';
import { WhatsappConversation } from './entities/whatsapp-conversation.entity';

const ctx = { organizationId: 'org1', phoneNumberId: 'pn', accessToken: 'tok' };
const WA = '5511987654321';
const NOW = new Date('2031-05-01T12:00:00Z');
const MON = '2031-05-05';
const iso = (hhmm: string) => new Date(`${MON}T${hhmm}:00Z`); // UTC; Sao Paulo = -3

const ana = { id: 'p1', name: 'Dra. Ana' };
const bia = { id: 'p2', name: 'Dr. Bia' };

// In-memory stand-in for ConversationStore (the row lock has a real-DB e2e).
function fakeStore() {
  const rows = new Map<string, WhatsappConversation>();
  return {
    rows,
    withConversation: jest.fn(
      async (
        organizationId: string,
        waId: string,
        fn: (c: WhatsappConversation) => Promise<unknown>,
      ) => {
        const key = `${organizationId}:${waId}`;
        const conv =
          rows.get(key) ??
          ({
            organizationId,
            waId,
            state: null,
            lastMessageId: null,
            handoffUntil: null,
            updatedAt: new Date(),
          } as WhatsappConversation);
        rows.set(key, conv);
        const out = await fn(conv);
        conv.updatedAt = new Date();
        return out;
      },
    ),
  };
}

function setup(
  over: { booking?: boolean; services?: unknown[]; pros?: unknown[] } = {},
) {
  const store = fakeStore();
  const org = {
    id: 'org1',
    name: 'Clínica Sol',
    timezone: 'America/Sao_Paulo',
    address: 'Rua A, 10',
    settings: { whatsappBooking: over.booking ?? true },
  };
  const services = over.services ?? [
    { id: 's1', name: 'Limpeza', durationMin: 30 },
  ];
  const booking = {
    listServices: jest.fn().mockResolvedValue(services),
    listProfessionals: jest.fn().mockResolvedValue(over.pros ?? [ana, bia]),
    listDays: jest.fn().mockResolvedValue([MON]),
    listSlots: jest.fn().mockResolvedValue([
      { start: iso('13:00'), professionalId: 'p1' },
      { start: iso('13:15'), professionalId: 'p2' },
    ]),
    findOrCreateClientByPhone: jest
      .fn()
      .mockResolvedValue({ id: 'c1', name: 'Maria' }),
    book: jest.fn().mockResolvedValue({
      startDate: iso('13:00'),
      service: { name: 'Limpeza' },
      professional: ana,
    }),
    upcoming: jest.fn().mockResolvedValue([]),
    cancel: jest.fn().mockResolvedValue({ status: 'cancelado' }),
    notifyReception: jest.fn().mockResolvedValue(undefined),
  };
  const api = {
    sendText: jest.fn().mockResolvedValue('w'),
    sendButtons: jest.fn().mockResolvedValue('w'),
    sendList: jest.fn().mockResolvedValue('w'),
  };
  const inbound = new WhatsappInbound();
  const svc = new ConversationService(
    inbound,
    store as never,
    booking as never,
    api as never,
    { findOne: jest.fn().mockResolvedValue(org) } as never,
    {} as never,
    {} as never,
  );
  let seq = 0;
  const send = (m: object) =>
    svc.onMessage(
      ctx,
      normalizeMessage({
        id: `m${++seq}`,
        from: WA,
        timestamp: '1',
        ...m,
      } as never),
    );
  const text = (body: string) => send({ type: 'text', text: { body } });
  const reply = (id: string) =>
    send({
      type: 'interactive',
      interactive: {
        type:
          id.startsWith('confirm') || id.startsWith('menu')
            ? 'button_reply'
            : 'list_reply',
        ...(id.startsWith('confirm') || id.startsWith('menu')
          ? { button_reply: { id, title: 't' } }
          : { list_reply: { id, title: 't' } }),
      },
    });
  const state = () => store.rows.get(`org1:${WA}`)?.state;
  const sent = () => [
    ...api.sendText.mock.calls.map((c) => ({ kind: 'text', body: c[2] })),
    ...api.sendButtons.mock.calls.map((c) => ({
      kind: 'buttons',
      body: c[2],
      options: c[3],
    })),
    ...api.sendList.mock.calls.map((c) => ({
      kind: 'list',
      body: c[2],
      options: c[4],
    })),
  ];
  const totalSent = () => sent().length;
  return {
    svc,
    inbound,
    store,
    booking,
    api,
    org,
    text,
    reply,
    state,
    send,
    totalSent,
  };
}

const lastList = (api: ReturnType<typeof setup>['api']) =>
  api.sendList.mock.calls.at(-1)![4] as {
    id: string;
    title: string;
    description?: string;
  }[];
const lastButtons = (api: ReturnType<typeof setup>['api']) =>
  api.sendButtons.mock.calls.at(-1)![3] as { id: string; title: string }[];

describe('ConversationService', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW }));
  afterEach(() => jest.useRealTimers());

  it('any message in an idle conversation gets the greeting + 3-button menu', async () => {
    const s = setup();
    await expect(s.text('oi')).resolves.toBe(true);
    const [, to, body, buttons] = s.api.sendButtons.mock.calls[0];
    expect(to).toBe(WA);
    expect(body).toContain('Clínica Sol');
    expect(buttons.map((b: { title: string }) => b.title)).toEqual([
      'Agendar consulta',
      'Meus agendamentos',
      'Falar com a recepção',
    ]);
    expect(s.state()).toEqual({ step: 'menu' });
  });

  it('walks the whole flow: service, professional, any, day, slot, confirm, book', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:book');
    expect(lastList(s.api)).toEqual([
      { id: 'svc:s1', title: 'Limpeza', description: '30 min' },
    ]);
    await s.reply('svc:s1');
    expect(lastList(s.api).map((r) => r.id)).toEqual([
      'pro:any',
      'pro:p1',
      'pro:p2',
    ]);
    expect(lastList(s.api)[0].title).toBe('Qualquer um');
    await s.reply('pro:any');
    expect(s.booking.listDays).toHaveBeenCalledWith('org1', 's1', 'any', 14);
    expect(lastList(s.api)).toEqual([{ id: `day:${MON}`, title: 'seg 05/05' }]);
    await s.reply(`day:${MON}`);
    expect(lastList(s.api).map((r) => r.title)).toEqual(['10:00', '10:15']);
    await s.reply(`slot:${iso('13:15').toISOString()}|p2`);
    const [, , body, buttons] = s.api.sendButtons.mock.calls.at(-1)!;
    expect(body).toContain('Limpeza');
    expect(body).toContain('Dr. Bia');
    expect(body).toContain('10:15');
    expect(body).toContain('Rua A, 10');
    expect(buttons.map((b: { title: string }) => b.title)).toEqual([
      'Confirmar',
      'Cancelar',
    ]);
    await s.reply('confirm:yes');
    // books the professional the slot resolved to, not 'any'
    expect(s.booking.book).toHaveBeenCalledWith('org1', {
      serviceId: 's1',
      professionalId: 'p2',
      start: iso('13:15'),
      clientId: 'c1',
    });
    const confirmation = s.api.sendText.mock.calls.at(-1)![2];
    for (const part of [
      'Limpeza',
      '10:00',
      'Dra. Ana',
      'Clínica Sol',
      'Rua A, 10',
    ]) {
      expect(confirmation).toContain(part);
    }
    expect(s.state()).toBeNull();
  });

  it('skips the professional step when the service has exactly one', async () => {
    const s = setup({ pros: [ana] });
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    expect(s.booking.listDays).toHaveBeenCalledWith('org1', 's1', 'p1', 14);
    expect(lastList(s.api)[0].id).toBe(`day:${MON}`);
    expect(s.state()).toMatchObject({ step: 'day', professionalId: 'p1' });
  });

  it('paginates days (9 + Mais dias) and slots', async () => {
    const s = setup({ pros: [ana] });
    const days = Array.from(
      { length: 12 },
      (_, i) => `2031-05-${String(i + 5).padStart(2, '0')}`,
    );
    s.booking.listDays.mockResolvedValue(days);
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    let rows = lastList(s.api);
    expect(rows).toHaveLength(10);
    expect(rows.slice(0, 9).map((r) => r.id)).toEqual(
      days.slice(0, 9).map((d) => `day:${d}`),
    );
    expect(rows[9]).toEqual({ id: 'more:days:1', title: 'Mais dias' });
    await s.reply('more:days:1');
    rows = lastList(s.api);
    expect(rows.map((r) => r.id)).toEqual(days.slice(9).map((d) => `day:${d}`));

    const slots = Array.from({ length: 11 }, (_, i) => ({
      start: new Date(iso('11:00').getTime() + i * 900_000),
      professionalId: 'p1',
    }));
    s.booking.listSlots.mockResolvedValue(slots);
    await s.reply(`day:${days[0]}`);
    rows = lastList(s.api);
    expect(rows).toHaveLength(10);
    expect(rows[9]).toEqual({ id: 'more:slots:1', title: 'Mais horários' });
    await s.reply('more:slots:1');
    expect(lastList(s.api)).toHaveLength(2);
  });

  it('paginates services and professionals beyond 10 (nothing is cut)', async () => {
    const services = Array.from({ length: 11 }, (_, i) => ({
      id: `s${i}`,
      name: `Serviço ${i}`,
      durationMin: 30,
    }));
    const pros = Array.from({ length: 10 }, (_, i) => ({
      id: `p${i}`,
      name: `Pro ${i}`,
    }));
    const s = setup({ services, pros });
    await s.text('oi');
    await s.reply('menu:book');
    let rows = lastList(s.api);
    expect(rows).toHaveLength(10);
    expect(rows[9]).toEqual({ id: 'more:svcs:1', title: 'Mais serviços' });
    await s.reply('more:svcs:1');
    expect(lastList(s.api).map((r) => r.id)).toEqual(['svc:s9', 'svc:s10']);
    await s.reply('svc:s10');
    rows = lastList(s.api);
    expect(rows[0].id).toBe('pro:any');
    expect(rows[9]).toEqual({ id: 'more:pros:1', title: 'Mais profissionais' });
    await s.reply('more:pros:1');
    expect(lastList(s.api).map((r) => r.id)).toEqual(['pro:p8', 'pro:p9']);
    await s.reply('pro:p9');
    expect(s.booking.listDays).toHaveBeenCalledWith('org1', 's10', 'p9', 14);
  });

  it('no free day: says so and goes back to the menu', async () => {
    const s = setup({ pros: [ana] });
    s.booking.listDays.mockResolvedValue([]);
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    expect(s.api.sendButtons.mock.calls.at(-1)![2]).toContain(
      'Sem horários nos próximos 14 dias',
    );
    expect(s.state()).toEqual({ step: 'menu' });
  });

  it('unknown number: asks the name, rejects an invalid one, then continues', async () => {
    const s = setup({ pros: [ana] });
    s.booking.findOrCreateClientByPhone.mockImplementation(
      async (_o: string, _w: string, name?: string) =>
        name ? { id: 'new', name } : null,
    );
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    await s.reply(`day:${MON}`);
    await s.reply(`slot:${iso('13:00').toISOString()}|p1`);
    expect(s.api.sendText.mock.calls.at(-1)![2]).toContain(
      'Qual o seu nome completo?',
    );
    await s.text(' A ');
    expect(s.api.sendText.mock.calls.at(-1)![2]).toContain(
      'Qual o seu nome completo?',
    );
    expect(s.state()).toMatchObject({ step: 'name' });
    await s.text('x'.repeat(81));
    expect(s.state()).toMatchObject({ step: 'name' });
    await s.text('  Maria Silva ');
    expect(s.booking.findOrCreateClientByPhone).toHaveBeenLastCalledWith(
      'org1',
      WA,
      'Maria Silva',
    );
    expect(s.state()).toMatchObject({ step: 'confirm', clientId: 'new' });
  });

  it('slot taken at confirm: message + fresh list of the same day', async () => {
    const s = setup({ pros: [ana] });
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    await s.reply(`day:${MON}`);
    await s.reply(`slot:${iso('13:00').toISOString()}|p1`);
    s.booking.book.mockRejectedValue(new SlotTakenError());
    s.booking.listSlots.mockResolvedValue([
      { start: iso('14:00'), professionalId: 'p1' },
    ]);
    await s.reply('confirm:yes');
    const [, , body] = s.api.sendList.mock.calls.at(-1)!;
    expect(body).toContain('Esse horário acabou de ser ocupado');
    expect(lastList(s.api).map((r) => r.title)).toEqual(['11:00']);
    expect(s.state()).toMatchObject({ step: 'slot', date: MON });
  });

  it('slot taken and the day is now full: back to the day list', async () => {
    const s = setup({ pros: [ana] });
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    await s.reply(`day:${MON}`);
    await s.reply(`slot:${iso('13:00').toISOString()}|p1`);
    s.booking.book.mockRejectedValue(new SlotTakenError());
    s.booking.listSlots.mockResolvedValue([]);
    s.booking.listDays.mockResolvedValue(['2031-05-06']);
    await s.reply('confirm:yes');
    expect(s.api.sendList.mock.calls.at(-1)![2]).toContain('Qual dia');
    expect(lastList(s.api)[0].id).toBe('day:2031-05-06');
  });

  it('Meus agendamentos: lists, asks, cancels through BookingService', async () => {
    const s = setup();
    s.booking.upcoming.mockResolvedValue([
      {
        id: 'a1',
        startDate: iso('13:00'),
        service: { name: 'Limpeza' },
        professional: ana,
      },
    ]);
    await s.text('oi');
    await s.reply('menu:mine');
    expect(lastList(s.api)).toEqual([
      {
        id: 'apt:a1',
        title: '05/05 às 10:00',
        description: 'Limpeza - Dra. Ana',
      },
    ]);
    await s.reply('apt:a1');
    expect(lastButtons(s.api).map((b) => b.title)).toEqual([
      'Cancelar consulta',
      'Voltar',
    ]);
    await s.reply('ap:cancel');
    expect(s.booking.cancel).toHaveBeenCalledWith('org1', 'c1', 'a1');
    expect(s.api.sendText.mock.calls.at(-1)![2]).toContain('cancelada');
    expect(s.state()).toBeNull();
  });

  it('Meus agendamentos with nothing upcoming or an unknown client: text + menu', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:mine');
    expect(s.api.sendButtons.mock.calls.at(-1)![2]).toContain(
      'não tem consultas',
    );
    s.booking.findOrCreateClientByPhone.mockResolvedValue(null);
    await s.reply('menu:mine');
    expect(s.api.sendButtons.mock.calls.at(-1)![2]).toContain(
      'não tem consultas',
    );
    expect(s.state()).toEqual({ step: 'menu' });
  });

  it('handoff: notifies, stays silent (still handled) for 24h, then shows the menu', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:human');
    expect(s.booking.notifyReception).toHaveBeenCalledWith(
      'org1',
      'Cliente pediu atendimento pelo WhatsApp',
      ['Cliente: Maria', `Telefone: ${WA}`],
    );
    expect(s.api.sendText.mock.calls.at(-1)![2]).toContain('recepção');
    const before = s.totalSent();
    jest.setSystemTime(new Date(NOW.getTime() + 23 * 3_600_000));
    await expect(s.text('alô?')).resolves.toBe(true);
    expect(s.totalSent()).toBe(before);
    jest.setSystemTime(new Date(NOW.getTime() + 25 * 3_600_000));
    await s.text('oi');
    expect(s.totalSent()).toBe(before + 1);
    expect(s.api.sendButtons.mock.calls.at(-1)![2]).toContain('Clínica Sol');
  });

  it('30 min idle mid-flow: next message restarts at the menu, choices dropped', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    jest.setSystemTime(new Date(NOW.getTime() + 31 * 60_000));
    await s.reply('pro:p1');
    expect(s.api.sendButtons.mock.calls.at(-1)![2]).toContain('Clínica Sol');
    expect(s.state()).toEqual({ step: 'menu' });
    expect(s.booking.book).not.toHaveBeenCalled();
  });

  it('booking disabled: handler returns false and sends nothing', async () => {
    const s = setup({ booking: false });
    await expect(s.text('oi')).resolves.toBe(false);
    expect(s.totalSent()).toBe(0);
  });

  it('booking disabled: SAIR still reaches the reminder handler, the bot stays silent', async () => {
    const s = setup({ booking: false });
    s.svc.onModuleInit();
    const reminder = jest.fn(
      (_c: unknown, m: { type: string; body?: string }) =>
        m.type === 'text' && m.body === 'SAIR',
    );
    s.inbound.registerMessageHandler(
      reminder as never,
      PRIORITY_REMINDER_REPLY,
    );
    await s.inbound.onMessage(
      ctx,
      normalizeMessage({
        id: 'x1',
        from: WA,
        timestamp: '1',
        type: 'text',
        text: { body: 'SAIR' },
      }),
    );
    expect(reminder).toHaveBeenCalled();
    await s.inbound.onMessage(
      ctx,
      normalizeMessage({
        id: 'x2',
        from: WA,
        timestamp: '1',
        type: 'text',
        text: { body: 'oi' },
      }),
    );
    expect(s.totalSent()).toBe(0);
  });

  it('booking turned off mid-flow: next message gets no reply', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:book');
    const sent = s.totalSent();
    s.org.settings.whatsappBooking = false;
    await expect(s.reply('svc:s1')).resolves.toBe(false);
    expect(s.totalSent()).toBe(sent);
  });

  it.each([['no offerable services', { services: [] }]])(
    '%s: no "Agendar consulta" button',
    async (_n, over) => {
      const s = setup(over);
      await s.text('oi');
      expect(lastButtons(s.api).map((b) => b.id)).toEqual([
        'menu:mine',
        'menu:human',
      ]);
      // a stale "book" tap does not start the flow either
      await s.reply('menu:book');
      expect(s.api.sendList).not.toHaveBeenCalled();
    },
  );

  it('stale or foreign ids and stray text re-prompt once, with no side effects', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:book');
    const sentBefore = s.totalSent();
    // text, an id of another step, and a service of another clinic
    for (const input of [
      () => s.text('quero marcar'),
      () => s.reply(`day:${MON}`),
      () => s.reply('svc:other-clinic'),
    ]) {
      await input();
      const [, , body] = s.api.sendList.mock.calls.at(-1)!;
      expect(body).toContain('Escolha uma das opções abaixo');
      expect(s.state()).toMatchObject({ step: 'service' });
    }
    expect(s.totalSent()).toBe(sentBefore + 3);
    expect(s.booking.book).not.toHaveBeenCalled();
    expect(s.booking.cancel).not.toHaveBeenCalled();
    expect(s.booking.findOrCreateClientByPhone).not.toHaveBeenCalled();
  });

  it('a professional or appointment of another service/clinic is not accepted', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    await s.reply('pro:foreign');
    expect(s.state()).toMatchObject({ step: 'professional' });
    expect(s.booking.listDays).not.toHaveBeenCalled();

    s.booking.upcoming.mockResolvedValue([
      { id: 'mine', startDate: iso('13:00'), professional: ana },
    ]);
    jest.setSystemTime(new Date(NOW.getTime() + 31 * 60_000));
    await s.text('oi');
    await s.reply('menu:mine');
    await s.reply('apt:foreign');
    expect(s.state()).toMatchObject({ step: 'appointments' });
    expect(s.booking.cancel).not.toHaveBeenCalled();
  });

  it('a gone service (NotFound) restarts the conversation', async () => {
    const s = setup();
    await s.text('oi');
    await s.reply('menu:book');
    await s.reply('svc:s1');
    s.booking.listDays.mockRejectedValue(new NotFoundException());
    await s.reply('pro:p1');
    expect(s.api.sendButtons.mock.calls.at(-1)![2]).toContain('recomeçar');
    expect(s.state()).toEqual({ step: 'menu' });
  });

  it('the same message id delivered twice is handled once', async () => {
    const s = setup();
    const raw = {
      id: 'dup',
      from: WA,
      timestamp: '1',
      type: 'text',
      text: { body: 'oi' },
    };
    await s.svc.onMessage(ctx, normalizeMessage(raw));
    await expect(s.svc.onMessage(ctx, normalizeMessage(raw))).resolves.toBe(
      true,
    );
    expect(s.api.sendButtons).toHaveBeenCalledTimes(1);
  });

  it('SAIR reaches the reminder handler first (priority), never the conversation', async () => {
    const s = setup();
    s.svc.onModuleInit(); // conversation (50) registers BEFORE the reminder handler (10)
    const reminder = jest.fn(
      (_c: unknown, m: { type: string; body?: string }) =>
        m.type === 'text' && m.body === 'SAIR',
    );
    s.inbound.registerMessageHandler(
      reminder as never,
      PRIORITY_REMINDER_REPLY,
    );
    await s.inbound.onMessage(
      ctx,
      normalizeMessage({
        id: 'x1',
        from: WA,
        timestamp: '1',
        type: 'text',
        text: { body: 'SAIR' },
      }),
    );
    expect(reminder).toHaveBeenCalled();
    expect(s.api.sendButtons).not.toHaveBeenCalled();
    await s.inbound.onMessage(
      ctx,
      normalizeMessage({
        id: 'x2',
        from: WA,
        timestamp: '1',
        type: 'text',
        text: { body: 'oi' },
      }),
    );
    expect(s.api.sendButtons).toHaveBeenCalledTimes(1);
  });
});
