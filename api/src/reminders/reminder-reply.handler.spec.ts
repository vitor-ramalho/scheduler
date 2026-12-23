import {
  WhatsappInbound,
  normalizeMessage,
} from '../whatsapp/whatsapp-inbound';
import { ReminderReplyHandler } from './reminder-reply.handler';

const ctx = { organizationId: 'org1', phoneNumberId: 'pn', accessToken: 'tok' };
const START = new Date(Date.now() + 5 * 3_600_000);

function setup(apptOver: object = {}, logOver: object | null = {}) {
  const appt = {
    id: 'a1',
    status: 'agendado',
    startDate: START,
    organization: { name: 'Clínica X', timezone: 'America/Sao_Paulo' },
    professional: { name: 'Dr. João' },
    service: { name: 'Limpeza' },
    client: { name: 'Maria', phone: '11987654321' },
    ...apptOver,
  };
  const logs = {
    findOne: jest.fn(async ({ where }: any) =>
      logOver &&
      where.providerMessageId === 'wamid.R' &&
      where.organizationId === 'org1'
        ? { id: 'l1', appointmentId: 'a1', appointmentStart: START, ...logOver }
        : null,
    ),
    update: jest.fn(),
  };
  const d = {
    inbound: new WhatsappInbound(),
    logs,
    appointments: { findOne: jest.fn().mockResolvedValue(appt) },
    clients: { update: jest.fn() },
    orgs: { findOne: jest.fn().mockResolvedValue({ name: 'Clínica X' }) },
    reminders: { claim: jest.fn() },
    appointmentsService: { updateStatus: jest.fn() },
    booking: {
      notifyReception: jest.fn(),
      findOrCreateClientByPhone: jest.fn().mockResolvedValue({ id: 'c1' }),
      upcoming: jest.fn().mockResolvedValue([]),
    },
    api: { sendText: jest.fn() },
  };
  const h = new ReminderReplyHandler(
    d.inbound,
    d.logs as any,
    d.appointments as any,
    d.clients as any,
    d.orgs as any,
    d.reminders as any,
    d.appointmentsService as any,
    d.booking as any,
    d.api as any,
  );
  h.onModuleInit();
  return { h, d };
}

const button = (text: string, contextId = 'wamid.R') =>
  normalizeMessage({
    id: 'm',
    from: '5511987654321',
    timestamp: '1',
    type: 'button',
    context: { id: contextId },
    button: { payload: text, text },
  });
const text = (body: string) =>
  normalizeMessage({
    id: 'm',
    from: '5511987654321',
    timestamp: '1',
    type: 'text',
    text: { body },
  });

describe('ReminderReplyHandler', () => {
  it('Confirmar: agendado -> confirmado, log respondido, text reply', async () => {
    const { h, d } = setup();
    expect(await h.onMessage(ctx, button('Confirmar'))).toBe(true);
    expect(d.appointmentsService.updateStatus).toHaveBeenCalledWith(
      'a1',
      'org1',
      'confirmado',
    );
    expect(d.logs.update).toHaveBeenCalledWith('l1', {
      status: 'respondido',
      response: 'Confirmar',
    });
    expect(d.api.sendText).toHaveBeenCalledWith(
      { phoneNumberId: 'pn', accessToken: 'tok' },
      '5511987654321',
      expect.any(String),
    );
  });

  it('Não poderei ir (any case/accents): cancelado + reception notified', async () => {
    const { h, d } = setup();
    expect(await h.onMessage(ctx, button('NAO PODEREI IR'))).toBe(true);
    expect(d.appointmentsService.updateStatus).toHaveBeenCalledWith(
      'a1',
      'org1',
      'cancelado',
      { by: 'customer', actor: { type: 'customer' } },
    );
    expect(d.booking.notifyReception).toHaveBeenCalledWith(
      'org1',
      'Cliente cancelou pelo WhatsApp',
      expect.arrayContaining([
        expect.stringContaining('Maria'),
        expect.stringContaining('Limpeza'),
        expect.stringContaining('Dr. João'),
      ]),
    );
    expect(d.logs.update).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ status: 'respondido' }),
    );
  });

  it('a contextId that is not a log of this org is not handled (A-AC12)', async () => {
    const { h, d } = setup({}, null);
    expect(await h.onMessage(ctx, button('Confirmar'))).toBe(false);
    expect(
      await h.onMessage(
        { ...ctx, organizationId: 'org2' },
        button('Confirmar'),
      ),
    ).toBe(false);
    expect(d.appointmentsService.updateStatus).not.toHaveBeenCalled();
  });

  it.each([
    ['cancelled', { status: 'cancelado' }],
    ['past', { startDate: new Date(Date.now() - 1000) }],
    ['rescheduled', { startDate: new Date(START.getTime() + 3_600_000) }],
  ])('%s appointment: polite text, no change', async (_n, over) => {
    const { h, d } = setup(over);
    expect(await h.onMessage(ctx, button('Confirmar'))).toBe(true);
    expect(d.appointmentsService.updateStatus).not.toHaveBeenCalled();
    expect(d.logs.update).not.toHaveBeenCalled();
    expect(d.api.sendText).toHaveBeenCalledTimes(1);
  });

  it.each(['SAIR', ' sair ', 'SAIR.', 'Parar'])(
    '%s opts the client out',
    async (body) => {
      const { h, d } = setup();
      d.booking.upcoming.mockResolvedValue([{ id: 'a1', startDate: START }]);
      expect(await h.onMessage(ctx, text(body))).toBe(true);
      expect(d.clients.update).toHaveBeenCalledWith('c1', {
        whatsappOptOutAt: expect.any(Date),
      });
      expect(d.reminders.claim).toHaveBeenCalledWith(
        {
          appointmentId: 'a1',
          organizationId: 'org1',
          appointmentStart: START,
        },
        'whatsapp',
        'optout',
        'respondido',
        'SAIR',
      );
      expect(d.api.sendText.mock.calls[0][2]).toBe(
        'Pronto, você não receberá mais mensagens automáticas da Clínica X.',
      );
    },
  );

  it('other text is left to the next handler', async () => {
    const { h } = setup();
    expect(await h.onMessage(ctx, text('quero marcar'))).toBe(false);
  });

  describe('statuses', () => {
    it('maps delivered/read/failed and only moves forward', async () => {
      const { h, d } = setup();
      await h.onStatus(ctx, { id: 'wamid.R', status: 'delivered' });
      const [where, patch] = d.logs.update.mock.calls[0];
      expect(where).toMatchObject({
        providerMessageId: 'wamid.R',
        organizationId: 'org1',
      });
      expect(where.status.value).toEqual(['enviando', 'enviado']); // never from lido/respondido
      expect(patch).toEqual({ status: 'entregue' });

      await h.onStatus(ctx, {
        id: 'wamid.R',
        status: 'failed',
        errors: [{ message: 'bad number' }],
      });
      expect(d.logs.update.mock.calls[1][1]).toEqual({
        status: 'falhou',
        error: 'bad number',
      });
    });

    it('ignores statuses it does not map', async () => {
      const { h, d } = setup();
      await h.onStatus(ctx, { id: 'x', status: 'deleted' });
      expect(d.logs.update).not.toHaveBeenCalled();
    });
  });
});
