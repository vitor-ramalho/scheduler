import { DepositService } from '../src/deposits/deposit.service';
import { DepositExpiry } from '../src/booking/deposit-expiry';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';
// Real Postgres (DATABASE_URL). Skips when unreachable; every test uses its own org and cleans up.
import { config } from 'dotenv';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { AppointmentsService } from '../src/appointments/appointments.service';
import { BookingService } from '../src/booking/booking.service';
import { Client } from '../src/clients/entities/client.entity';
import { CommissionLedgerService } from '../src/commissions/commission-ledger.service';
import { OsOutboxService } from '../src/integrations/os-outbox.service';
import { LoyaltyOutboxService } from '../src/integrations/loyalty-outbox.service';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { ReminderLog } from '../src/reminders/entities/reminder-log.entity';
import { ReminderReplyHandler } from '../src/reminders/reminder-reply.handler';
import { ReminderService } from '../src/reminders/reminder.service';
import { RemindersAdminService } from '../src/reminders/reminders-admin.service';
import { Service } from '../src/services/entities/service.entity';
import {
  normalizeMessage,
  WhatsappInbound,
} from '../src/whatsapp/whatsapp-inbound';

config();
const H = 3_600_000;

describe('reminders (real Postgres)', () => {
  let ds: DataSource | null = null;
  const orgIds: string[] = [];

  beforeAll(async () => {
    try {
      const candidate = new DataSource({
        type: 'postgres',
        url: process.env.DATABASE_URL,
        entities: [join(__dirname, '..', 'src', '**', '*.entity.ts')],
        synchronize: false,
        connectTimeoutMS: 3000,
      });
      await candidate.initialize();
      ds = candidate;
    } catch {
      console.warn('Postgres unreachable: skipping reminders tests');
    }
  });

  afterAll(async () => {
    if (!ds) return;
    if (orgIds.length) await ds.getRepository(Organization).delete(orgIds);
    await ds.destroy();
  });

  async function world(opts: { approved?: boolean; whatsapp?: boolean } = {}) {
    const d = ds!;
    const tag = `rm${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    const org = await d.getRepository(Organization).save({
      name: tag,
      slug: tag,
      enabled: true,
      email: 'recepcao@example.com',
      settings: {
        reminders: {
          email: true,
          whatsapp: opts.whatsapp ?? true,
          leadHours: [24],
        },
        whatsappBooking: false,
      },
    });
    orgIds.push(org.id);
    const professional = await d
      .getRepository(Professional)
      .save({ name: 'Dr. João', organization: org });
    let seq = 0;
    const consentNow = new Date();
    const client = (over: Partial<Client> = {}) =>
      d.getRepository(Client).save({
        name: 'Maria',
        phone: `1198${String(Date.now() + ++seq).slice(-7)}`,
        email: `c${seq}@example.com`,
        whatsappConsentAt: consentNow,
        organization: org,
        ...over,
      });
    // start = hours from now; createdHoursAgo controls "booked inside the window"
    const appt = async (
      c: Client,
      startInH: number,
      over: { createdHoursAgo?: number } & Partial<Appointment> = {},
    ) => {
      const { createdHoursAgo = 72, ...rest } = over;
      const a = await d.getRepository(Appointment).save({
        client: c,
        professional,
        organization: org,
        startDate: new Date(Date.now() + startInH * H),
        endDate: new Date(Date.now() + startInH * H + 1_800_000),
        ...rest,
      });
      await d.getRepository(Appointment).update(a.id, {
        createdAt: new Date(Date.now() - createdHoursAgo * H),
      });
      return (await d.getRepository(Appointment).findOneBy({ id: a.id }))!;
    };

    const email = {
      sendAppointmentReminder: jest.fn().mockResolvedValue('<mid>'),
      sendAppointmentConfirmation: jest.fn(),
      sendProfessionalNotification: jest.fn(),
      sendReceptionNotice: jest.fn(),
    };
    const api = {
      sendTemplate: jest.fn().mockResolvedValue('wamid.OUT'),
      sendText: jest.fn(),
    };
    const connections = {
      refreshTemplates: jest.fn(),
      resolveByOrganizationId: jest
        .fn()
        .mockResolvedValue({ phoneNumberId: 'pn', accessToken: 'tok' }),
      isTemplateApproved: jest.fn().mockResolvedValue(opts.approved !== false),
    };
    // Only this test's org: other orgs in the dev DB must not be touched.
    const orgs = {
      find: () => d.getRepository(Organization).find({ where: { id: org.id } }),
    };
    const logsRepo = d.getRepository(ReminderLog);
    const reminders = new ReminderService(
      logsRepo,
      d.getRepository(Appointment),
      orgs as never,
      connections as never,
      api as never,
      email as never,
    );
    const logs = () =>
      logsRepo.find({
        where: { organizationId: org.id },
        order: { createdAt: 'ASC' },
      });
    return {
      org,
      professional,
      client,
      appt,
      email,
      api,
      connections,
      reminders,
      logs,
      logsRepo,
    };
  }

  it('L-AC1: sequential and concurrent runs send exactly one email + one WhatsApp', async () => {
    if (!ds) return;
    const w = await world();
    const c = await w.client();
    await w.appt(c, 20);
    await w.reminders.runOnce();
    await Promise.all([
      w.reminders.runOnce(),
      w.reminders.runOnce(),
      w.reminders.runOnce(),
    ]);
    expect(w.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
    expect(w.api.sendTemplate).toHaveBeenCalledTimes(1);
    const rows = await w.logs();
    expect(rows.map((r) => [r.channel, r.kind, r.status]).sort()).toEqual([
      ['email', 'lembrete_24h', 'enviado'],
      ['whatsapp', 'lembrete_24h', 'enviado'],
    ]);
    expect(rows.find((r) => r.channel === 'whatsapp')?.providerMessageId).toBe(
      'wamid.OUT',
    );
  });

  it('L-AC3: cancelled gets nothing; rescheduled gets a new reminder for the new start', async () => {
    if (!ds) return;
    const w = await world();
    const c = await w.client();
    await w.appt(c, 20, { status: 'cancelado' });
    await w.reminders.runOnce();
    expect(w.email.sendAppointmentReminder).not.toHaveBeenCalled();

    const moved = await w.appt(c, 22);
    await w.reminders.runOnce();
    expect(w.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
    await ds.getRepository(Appointment).update(moved.id, {
      startDate: new Date(Date.now() + 23 * H),
      endDate: new Date(Date.now() + 23 * H + 1_800_000),
    });
    await w.reminders.runOnce();
    expect(w.email.sendAppointmentReminder).toHaveBeenCalledTimes(2);
    expect(w.api.sendTemplate).toHaveBeenCalledTimes(2);
    expect(new Set((await w.logs()).map((r) => +r.appointmentStart)).size).toBe(
      2,
    );
  });

  it('L-AC4: no consent or opted out gets email only', async () => {
    if (!ds) return;
    const w = await world();
    const noConsent = await w.client({ whatsappConsentAt: null });
    const optedOut = await w.client({ whatsappOptOutAt: new Date() });
    await w.appt(noConsent, 20);
    await w.appt(optedOut, 21);
    await w.reminders.runOnce();
    expect(w.email.sendAppointmentReminder).toHaveBeenCalledTimes(2);
    expect(w.api.sendTemplate).not.toHaveBeenCalled();
  });

  it('template not approved: email only', async () => {
    if (!ds) return;
    const w = await world({ approved: false });
    await w.appt(await w.client(), 20);
    await w.reminders.runOnce();
    expect(w.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
    expect(w.api.sendTemplate).not.toHaveBeenCalled();
  });

  it('L-AC5: provider failure is logged with the reason, retried to 3 attempts, then stops', async () => {
    if (!ds) return;
    const w = await world();
    w.api.sendTemplate.mockRejectedValue(new Error('(#131026) undeliverable'));
    await w.appt(await w.client(), 20);
    for (let i = 0; i < 5; i++) await w.reminders.runOnce();
    const wa = (await w.logs()).find((r) => r.channel === 'whatsapp')!;
    expect(wa).toMatchObject({
      status: 'falhou',
      attempts: 3,
      error: '(#131026) undeliverable',
    });
    expect(w.api.sendTemplate).toHaveBeenCalledTimes(3);
    expect(w.email.sendAppointmentReminder).toHaveBeenCalledTimes(1);
  });

  it('a claim stuck in enviando (process died) is retried after 10 min, not before', async () => {
    if (!ds) return;
    const w = await world();
    await w.appt(await w.client(), 20);
    w.api.sendTemplate.mockImplementationOnce(() => new Promise(() => {})); // hangs: simulates a crash mid-send
    void w.reminders.runOnce();
    await new Promise((r) => setTimeout(r, 300));
    await w.reminders.runOnce(); // fresh claim: left alone
    expect(w.api.sendTemplate).toHaveBeenCalledTimes(1);
    await ds.query(
      `UPDATE reminder_log SET "updatedAt" = now() - interval '11 minutes' WHERE channel = 'whatsapp' AND status = 'enviando'`,
    );
    await w.reminders.runOnce();
    expect(w.api.sendTemplate).toHaveBeenCalledTimes(2);
    const wa = (await w.logs()).find((r) => r.channel === 'whatsapp')!;
    expect(wa).toMatchObject({ status: 'enviado', attempts: 2 });
  });

  it('an appointment created inside the window gets no reminder', async () => {
    if (!ds) return;
    const w = await world();
    await w.appt(await w.client(), 20, { createdHoursAgo: 2 });
    await w.reminders.runOnce();
    expect(w.email.sendAppointmentReminder).not.toHaveBeenCalled();
    expect(w.api.sendTemplate).not.toHaveBeenCalled();
  });

  it('task 13: confirmation only for recent agenda appointments with consent', async () => {
    if (!ds) return;
    const w = await world();
    const c = await w.client();
    const noConsent = await w.client({ whatsappConsentAt: null });
    await w.appt(c, 72, { createdHoursAgo: 0.1 }); // yes
    await w.appt(noConsent, 73, { createdHoursAgo: 0.1 });
    await w.appt(c, 74, { createdHoursAgo: 0.1, source: 'whatsapp' });
    await w.appt(c, 75, { createdHoursAgo: 2 });
    await w.reminders.runOnce();
    await w.reminders.runOnce();
    expect(w.api.sendTemplate).toHaveBeenCalledTimes(1);
    expect(w.api.sendTemplate.mock.calls[0][2]).toBe('confirmacao_agendamento');
    expect((await w.logs()).map((r) => r.kind)).toEqual(['confirmacao']);
  });

  it('task 14: Confirmar, Não poderei ir, SAIR, statuses and org isolation', async () => {
    if (!ds) return;
    const w = await world();
    const d = ds;
    const email = w.email as unknown as EmailService;
    const appointmentsService = new AppointmentsService(
      d.getRepository(Appointment),
      d.getRepository(Client),
      d.getRepository(Professional),
      d.getRepository(Service),
      email,
      { enqueueOnRealizado: jest.fn() } as unknown as OsOutboxService,
      { enqueue: () => Promise.resolve() } as unknown as LoyaltyOutboxService,
      new DepositService(
        d.getRepository(AppointmentDeposit),
        d,
        new CommissionLedgerService(d),
      ),
      new CommissionLedgerService(d),
    );
    const booking = new BookingService(
      d.getRepository(Service),
      d.getRepository(Appointment),
      d.getRepository(Client),
      d.getRepository(Organization),
      appointmentsService,
      email,
      {
        run: (org: string) =>
          new DepositService(
            d.getRepository(AppointmentDeposit),
            d,
            new CommissionLedgerService(d),
          ).expireDue(new Date(), org),
      } as unknown as DepositExpiry,
    );
    const inbound = new WhatsappInbound();
    const handler = new ReminderReplyHandler(
      inbound,
      w.logsRepo,
      d.getRepository(Appointment),
      d.getRepository(Client),
      d.getRepository(Organization),
      w.reminders,
      appointmentsService,
      booking,
      w.api as never,
    );
    handler.onModuleInit();
    const ctx = {
      organizationId: w.org.id,
      phoneNumberId: 'pn',
      accessToken: 'tok',
    };
    const press = (text: string, contextId: string, from: string) =>
      inbound.onMessage(
        ctx,
        normalizeMessage({
          id: 'm',
          from,
          timestamp: '1',
          type: 'button',
          context: { id: contextId },
          button: { payload: text, text },
        }),
      );

    const maria = await w.client({ phone: '(11) 98765-4321' });
    const joao = await w.client({ name: 'João' });
    const a1 = await w.appt(maria, 20);
    const a2 = await w.appt(joao, 21);
    await w.reminders.runOnce();
    const waLog = (id: string) =>
      w.logsRepo.findOneByOrFail({
        appointmentId: id,
        channel: 'whatsapp',
        kind: 'lembrete_24h',
      });
    const status = (id: string) =>
      d
        .getRepository(Appointment)
        .findOneByOrFail({ id })
        .then((a) => a.status);

    // another clinic's reply to our wamid is not matched (A-AC12)
    const other = await world();
    await inbound.onMessage(
      { ...ctx, organizationId: other.org.id },
      normalizeMessage({
        id: 'm',
        from: '5511987654321',
        timestamp: '1',
        type: 'button',
        context: { id: 'wamid.OUT' },
        button: { payload: 'Confirmar', text: 'Confirmar' },
      }),
    );
    expect(await status(a1.id)).toBe('agendado');

    await press('Confirmar', 'wamid.OUT', '5511987654321');
    expect(await status(a1.id)).toBe('confirmado');
    expect(await waLog(a1.id)).toMatchObject({
      status: 'respondido',
      response: 'Confirmar',
    });

    // statuses never downgrade respondido
    await handler.onStatus(ctx, { id: 'wamid.OUT', status: 'delivered' });
    expect((await waLog(a1.id)).status).toBe('respondido');

    // second client: give it its own wamid, then cancel
    await w.logsRepo.update(
      { id: (await waLog(a2.id)).id },
      { providerMessageId: 'wamid.JOAO' },
    );
    await handler.onStatus(ctx, { id: 'wamid.JOAO', status: 'read' });
    expect((await waLog(a2.id)).status).toBe('lido');
    await handler.onStatus(ctx, { id: 'wamid.JOAO', status: 'delivered' });
    expect((await waLog(a2.id)).status).toBe('lido');
    await press('Não poderei ir', 'wamid.JOAO', '5511999990000');
    expect(await status(a2.id)).toBe('cancelado');
    expect(w.email.sendReceptionNotice).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'recepcao@example.com',
        subject: 'Cliente cancelou pelo WhatsApp',
      }),
    );

    // SAIR by phone (wa_id without formatting) -> opt-out, then no more WhatsApp for Maria
    await w.appt(maria, 22);
    await inbound.onMessage(
      ctx,
      normalizeMessage({
        id: 'm',
        from: '5511987654321',
        timestamp: '1',
        type: 'text',
        text: { body: 'sair' },
      }),
    );
    expect(
      (await d.getRepository(Client).findOneByOrFail({ id: maria.id }))
        .whatsappOptOutAt,
    ).not.toBeNull();
    expect(
      await w.logsRepo.findOneBy({ appointmentId: a1.id, kind: 'optout' }),
    ).toMatchObject({ response: 'SAIR' });
    w.api.sendTemplate.mockClear();
    await w.reminders.runOnce();
    expect(w.api.sendTemplate).not.toHaveBeenCalled();

    // history is org-scoped
    const admin = new RemindersAdminService(
      d.getRepository(Organization),
      d.getRepository(Appointment),
      w.logsRepo,
    );
    expect((await admin.history(other.org.id, a1.id)).items).toEqual([]);
    const mine = (await admin.history(w.org.id, a1.id)).items;
    expect(mine.length).toBeGreaterThan(0);
    expect(mine[0].clientName).toBe('Maria');
  });
});
