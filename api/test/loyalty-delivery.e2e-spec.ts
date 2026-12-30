// Real Postgres (DATABASE_URL) + a fake Caixa that follows CONTRACT fidelidade §2 (v1.1).
// Drives the real AppointmentsService.updateStatus so the status flow is covered end to end.
import { ConfigService } from '@nestjs/config';
import { config } from 'dotenv';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { AppointmentsService } from '../src/appointments/appointments.service';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { Client } from '../src/clients/entities/client.entity';
import { CommissionLedgerService } from '../src/commissions/commission-ledger.service';
import { DepositService } from '../src/deposits/deposit.service';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';
import {
  LoyaltyDelivery,
  LoyaltyPayload,
} from '../src/integrations/entities/loyalty-delivery.entity';
import { OrganizationIntegration } from '../src/integrations/entities/organization-integration.entity';
import { OsDelivery } from '../src/integrations/entities/os-delivery.entity';
import { IntegrationsService } from '../src/integrations/integrations.service';
import { LoyaltyOutboxService } from '../src/integrations/loyalty-outbox.service';
import { signRequest } from '../src/integrations/os-delivery.logic';
import { OsOutboxService } from '../src/integrations/os-outbox.service';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';

config();
const TOKEN_KEY = Buffer.alloc(32, 9).toString('base64');
const API_KEY = 'sk_live_loyaltykey123456';

describe('Loyalty delivery (real Postgres + fake Caixa)', () => {
  let ds: DataSource | null = null;
  let server: Server;
  let baseUrl: string;
  // Forced reply for the next requests; null = behave like the Caixa (ledger below).
  let forced: { status: number; body: unknown } | null = null;
  const received: { headers: IncomingMessage['headers']; body: string }[] = [];
  // Fake Caixa ledger: (externalRef,type) idempotency; reversal needs a credit.
  const ledger = new Set<string>();
  const points = new Map<string, number>();
  const orgIds: string[] = [];

  function caixa(raw: string, headers: IncomingMessage['headers']) {
    const ts = Number(headers['x-softv-timestamp']);
    if (
      headers.authorization !== `Bearer ${API_KEY}` ||
      headers['x-softv-signature'] !== signRequest(API_KEY, ts, raw) ||
      Math.abs(Date.now() / 1000 - ts) > 300
    ) {
      return { status: 401, body: { code: 'UNAUTHORIZED' } };
    }
    const e = JSON.parse(raw) as LoyaltyPayload;
    if (!/^\+55\d{10,11}$/.test(e.customer?.phone ?? '')) {
      return { status: 400, body: { code: 'INVALID_BODY' } };
    }
    const k = `${e.externalRef}|${e.type}`;
    if (ledger.has(k)) return { status: 200, body: { status: 'duplicate' } };
    const phone = e.customer.phone;
    if (e.type === 'reversal' && !ledger.has(`${e.externalRef}|credit`)) {
      return {
        status: 200,
        body: { status: 'ignored', reason: 'NOT_CREDITED' },
      };
    }
    ledger.add(k);
    const p = (points.get(phone) ?? 0) + (e.type === 'credit' ? 1 : -1);
    points.set(phone, p);
    return {
      status: 200,
      body: {
        status: e.type === 'credit' ? 'credited' : 'reversed',
        cardId: 'card-1',
        points: p,
      },
    };
  }

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        const r = forced ?? caixa(body, req.headers);
        res.writeHead(r.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(r.body));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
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
      console.warn('Postgres unreachable: skipping loyalty-delivery tests');
    }
  });

  beforeEach(() => {
    forced = null;
  });

  afterAll(async () => {
    server.close();
    if (!ds) return;
    if (orgIds.length) await ds.getRepository(Organization).delete(orgIds);
    await ds.destroy();
  });

  async function world(opts: { loyalty?: boolean; phone?: string } = {}) {
    const d = ds!;
    const tag = `ly${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    const org = await d
      .getRepository(Organization)
      .save({ name: tag, slug: tag, enabled: true });
    orgIds.push(org.id);
    const cfg = {
      get: () => ({ tokenKey: TOKEN_KEY }),
    } as unknown as ConfigService;
    const loyalty = new LoyaltyOutboxService(
      d.getRepository(LoyaltyDelivery),
      d.getRepository(OrganizationIntegration),
      cfg,
    );
    const integrations = new IntegrationsService(
      d.getRepository(OrganizationIntegration),
      d.getRepository(OsDelivery),
      cfg,
      loyalty,
    );
    // OS sending off: only loyalty events reach the fake Caixa.
    await integrations.update(org.id, {
      caixaBaseUrl: baseUrl,
      key: API_KEY,
      enabled: false,
      loyaltyEnabled: opts.loyalty ?? true,
    });
    const ledgerSvc = new CommissionLedgerService(d);
    const appointments = new AppointmentsService(
      d.getRepository(Appointment),
      d.getRepository(Client),
      d.getRepository(Professional),
      d.getRepository(Service),
      {} as unknown as EmailService,
      new OsOutboxService(
        d.getRepository(OsDelivery),
        d.getRepository(OrganizationIntegration),
        cfg,
      ),
      loyalty,
      new DepositService(d.getRepository(AppointmentDeposit), d, ledgerSvc),
      ledgerSvc,
    );
    const service = await d
      .getRepository(Service)
      .save({ name: 'Corte', durationMin: 30, price: 50, organization: org });
    const professional = await d
      .getRepository(Professional)
      .save({ name: 'Dra. Bia', organization: org });
    const digits = String(Date.now()).slice(-8);
    const client = await d.getRepository(Client).save({
      name: 'Maria',
      phone: opts.phone ?? `319${digits}`,
      organization: org,
    });
    const appt = await d.getRepository(Appointment).save({
      client,
      professional,
      service,
      organization: org,
      status: 'confirmado',
      startDate: new Date(),
      endDate: new Date(Date.now() + 1_800_000),
    });
    const set = (s: Appointment['status']) =>
      appointments.updateStatus(appt.id, org.id, s);
    const rows = () =>
      d.getRepository(LoyaltyDelivery).find({
        where: { appointmentId: appt.id },
        order: { cycle: 'ASC', type: 'ASC' },
      });
    const mine = () =>
      received
        .filter((r) => r.body.includes(appt.id))
        .map((r) => JSON.parse(r.body) as LoyaltyPayload);
    return { org, integrations, loyalty, appt, client, set, rows, mine };
  }

  it('credits on realizado with a signed contract body, once', async () => {
    if (!ds) return;
    const w = await world();
    await w.set('realizado');
    await w.set('realizado'); // re-marking never duplicates
    await w.loyalty.deliverDue();

    const sent = w.mine();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toEqual({
      externalRef: `agendador:appointment:${w.appt.id}:1`,
      type: 'credit',
      occurredAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) as unknown,
      customer: { name: 'Maria', phone: `+55${w.client.phone}` },
      amountCents: 5000,
    });
    const [row] = await w.rows();
    expect(row).toMatchObject({
      status: 'delivered',
      attempts: 1,
      cycle: 1,
      result: { status: 'credited' },
    });
  });

  it('reverses when a realizado goes back, and re-credits on a new cycle', async () => {
    if (!ds) return;
    const w = await world();
    await w.set('realizado');
    await w.loyalty.deliverDue();
    await w.set('confirmado'); // desfeito
    await w.loyalty.deliverDue();
    await w.set('realizado'); // again
    await w.loyalty.deliverDue();

    expect(
      w.mine().map((e) => [e.type, e.externalRef.split(':').pop()]),
    ).toEqual([
      ['credit', '1'],
      ['reversal', '1'],
      ['credit', '2'],
    ]);
    expect(
      (await w.rows()).map((r) => [r.cycle, r.type, r.result?.status]),
    ).toEqual([
      [1, 'credit', 'credited'],
      [1, 'reversal', 'reversed'],
      [2, 'credit', 'credited'],
    ]);
    expect(points.get(`+55${w.client.phone}`)).toBe(1); // ends credited
  });

  it('cancelled after realizado reverses; reversal waits for a pending credit', async () => {
    if (!ds) return;
    const w = await world();
    await w.set('realizado');
    await w.set('cancelado'); // credit never left the outbox yet
    forced = { status: 503, body: {} };
    await w.loyalty.deliverDue(); // credit fails, reversal must not be claimed
    expect(w.mine().map((e) => e.type)).toEqual(['credit']);

    forced = null;
    await ds
      .getRepository(LoyaltyDelivery)
      .update({ appointmentId: w.appt.id }, { nextAttemptAt: new Date(0) });
    await w.loyalty.deliverDue(); // credit delivered
    await w.loyalty.deliverDue(); // now the reversal
    expect(w.mine().map((e) => e.type)).toEqual([
      'credit',
      'credit',
      'reversal',
    ]);
    expect((await w.rows()).map((r) => r.result?.status)).toEqual([
      'credited',
      'reversed',
    ]);
  });

  it('sends nothing for faltou or cancelado before realizado', async () => {
    if (!ds) return;
    const a = await world();
    await a.set('faltou');
    const b = await world();
    await b.set('cancelado');
    await a.loyalty.deliverDue();
    expect(await a.rows()).toHaveLength(0);
    expect(await b.rows()).toHaveLength(0);
    expect([...a.mine(), ...b.mine()]).toHaveLength(0);
  });

  it('sends nothing while the toggle is off (default) and skips non-BR phones', async () => {
    if (!ds) return;
    const off = await world({ loyalty: false });
    await off.set('realizado');
    expect(await off.rows()).toHaveLength(0);
    expect(await off.integrations.get(off.org.id)).toMatchObject({
      loyaltyEnabled: false,
    });

    const intl = await world({ phone: '14155550100' });
    await intl.set('realizado');
    expect(await intl.rows()).toHaveLength(0);
  });

  it('defaults the toggle to off for a new integration', async () => {
    if (!ds) return;
    const w = await world();
    const tag = `lyf${Date.now()}`;
    const org = await ds
      .getRepository(Organization)
      .save({ name: tag, slug: tag, enabled: true });
    orgIds.push(org.id);
    await w.integrations.update(org.id, {
      caixaBaseUrl: baseUrl,
      key: API_KEY,
    });
    expect(await w.integrations.get(org.id)).toMatchObject({
      enabled: true,
      loyaltyEnabled: false,
    });
  });

  it('parks a reversal while the toggle is off and sends it when turned on', async () => {
    if (!ds) return;
    const w = await world();
    await w.set('realizado');
    await w.loyalty.deliverDue();
    await w.integrations.update(w.org.id, { loyaltyEnabled: false });
    await w.set('agendado');
    await w.loyalty.deliverDue();
    const parked = (await w.rows())[1];
    expect(parked).toMatchObject({
      type: 'reversal',
      status: 'pending',
      attempts: 0,
    });
    expect(parked.nextAttemptAt.getTime()).toBeGreaterThan(
      Date.now() + 30 * 60_000,
    );

    await w.integrations.update(w.org.id, { loyaltyEnabled: true });
    await w.loyalty.deliverDue();
    expect((await w.rows())[1]).toMatchObject({
      status: 'delivered',
      result: { status: 'reversed' },
    });
  });

  it('retries 5xx/429 with backoff; duplicate and ignored count as delivered', async () => {
    if (!ds) return;
    const repo = ds.getRepository(LoyaltyDelivery);
    for (const status of [503, 429]) {
      const w = await world();
      await w.set('realizado');
      forced = { status, body: {} };
      await w.loyalty.deliverDue();
      const [row] = await w.rows();
      expect(row).toMatchObject({
        status: 'pending',
        attempts: 1,
        lastError: `HTTP ${status}`,
      });
      expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000);
    }

    for (const body of [
      { status: 'duplicate' },
      { status: 'ignored', reason: 'NO_CARD' },
    ]) {
      const w = await world();
      await w.set('realizado');
      forced = { status: 200, body };
      await w.loyalty.deliverDue();
      expect(
        await repo.findOneByOrFail({ appointmentId: w.appt.id }),
      ).toMatchObject({
        status: 'delivered',
        result: body,
      });
    }
  });

  it('records 403 MODULE_DISABLED as failed without retry, and never fails the status change', async () => {
    if (!ds) return;
    const w = await world();
    const saved = await w.set('realizado');
    expect(saved.status).toBe('realizado');
    forced = { status: 403, body: { code: 'MODULE_DISABLED' } };
    await w.loyalty.deliverDue();
    const [row] = await w.rows();
    expect(row).toMatchObject({
      status: 'failed',
      attempts: 1,
      lastError: 'HTTP 403 MODULE_DISABLED',
    });
    const before = w.mine().length;
    await ds
      .getRepository(LoyaltyDelivery)
      .update(row.id, { nextAttemptAt: new Date(0) });
    await w.loyalty.deliverDue();
    expect(w.mine()).toHaveLength(before); // no retry
  });
});
