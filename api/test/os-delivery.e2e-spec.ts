// Real Postgres (DATABASE_URL) + a local fake Caixa. Skips when Postgres is unreachable.
import { ConfigService } from '@nestjs/config';
import { config } from 'dotenv';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { Client } from '../src/clients/entities/client.entity';
import { OrganizationIntegration } from '../src/integrations/entities/organization-integration.entity';
import { OsDelivery } from '../src/integrations/entities/os-delivery.entity';
import { IntegrationsService } from '../src/integrations/integrations.service';
import { signRequest } from '../src/integrations/os-delivery.logic';
import { OsOutboxService } from '../src/integrations/os-outbox.service';
import { LoyaltyOutboxService } from '../src/integrations/loyalty-outbox.service';
import { LoyaltyDelivery } from '../src/integrations/entities/loyalty-delivery.entity';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';

config();
const TOKEN_KEY = Buffer.alloc(32, 7).toString('base64');
const API_KEY = 'sk_live_testkey1234567890';

describe('OS delivery (real Postgres)', () => {
  let ds: DataSource | null = null;
  let server: Server;
  let baseUrl: string;
  let respond: { status: number; body: unknown };
  const received: { headers: IncomingMessage['headers']; body: string }[] = [];
  const orgIds: string[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.writeHead(respond.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(respond.body));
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
      console.warn('Postgres unreachable: skipping os-delivery tests');
    }
  });

  afterAll(async () => {
    server.close();
    if (!ds) return;
    if (orgIds.length) await ds.getRepository(Organization).delete(orgIds);
    await ds.destroy();
  });

  async function world(enabled = true) {
    const d = ds!;
    const tag = `os${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    const org = await d
      .getRepository(Organization)
      .save({ name: tag, slug: tag, enabled: true });
    orgIds.push(org.id);
    const config = {
      get: () => ({ tokenKey: TOKEN_KEY }),
    } as unknown as ConfigService;
    const integrations = new IntegrationsService(
      d.getRepository(OrganizationIntegration),
      d.getRepository(OsDelivery),
      config,
      new LoyaltyOutboxService(
        d.getRepository(LoyaltyDelivery),
        d.getRepository(OrganizationIntegration),
        config,
      ),
    );
    await integrations.update(org.id, {
      caixaBaseUrl: baseUrl,
      key: API_KEY,
      enabled,
    });
    const outbox = new OsOutboxService(
      d.getRepository(OsDelivery),
      d.getRepository(OrganizationIntegration),
      config,
    );
    const service = await d
      .getRepository(Service)
      .save({ name: 'Limpeza', durationMin: 30, price: 80, organization: org });
    const professional = await d
      .getRepository(Professional)
      .save({ name: 'Dra. Bia', organization: org });
    const client = await d.getRepository(Client).save({
      name: 'Maria',
      phone: `1198${tag.slice(-7)}`,
      organization: org,
    });
    const saved = await d.getRepository(Appointment).save({
      client,
      professional,
      service,
      organization: org,
      status: 'realizado',
      startDate: new Date(),
      endDate: new Date(Date.now() + 1_800_000),
    });
    const appt = await d.getRepository(Appointment).findOneOrFail({
      where: { id: saved.id },
      relations: ['client', 'professional', 'organization', 'service'],
    });
    return { org, integrations, outbox, appt };
  }

  it('stores the key encrypted and never returns it', async () => {
    if (!ds) return;
    const { org, integrations } = await world();
    const view = await integrations.get(org.id);
    expect(JSON.stringify(view)).not.toContain(API_KEY);
    expect(view).toMatchObject({ configured: true, keyHint: 'sk_live_tes…' });
    const row = await ds
      .getRepository(OrganizationIntegration)
      .findOneByOrFail({ organizationId: org.id });
    expect(row.keyEncrypted).toMatch(/^v1:/);
    expect(row.keyEncrypted).not.toContain(API_KEY);
  });

  it('enqueues once, delivers a signed request and records the OS number', async () => {
    if (!ds) return;
    const { org, outbox, appt } = await world();
    await outbox.enqueueOnRealizado(appt);
    await outbox.enqueueOnRealizado(appt); // idempotent
    const repo = ds.getRepository(OsDelivery);
    expect(await repo.countBy({ organizationId: org.id })).toBe(1);

    received.length = 0;
    respond = { status: 201, body: { id: 'x', number: 'OS-000001' } };
    await outbox.deliverDue();

    const mine = received.filter((r) => r.body.includes(appt.id));
    expect(mine).toHaveLength(1);
    const { headers, body } = mine[0];
    expect(headers.authorization).toBe(`Bearer ${API_KEY}`);
    expect(headers['x-softv-signature']).toBe(
      signRequest(API_KEY, Number(headers['x-softv-timestamp']), body),
    );
    expect(JSON.parse(body).items[0]).toEqual({
      description: 'Limpeza',
      quantity: 1,
      unitPrice: 80,
    });
    const row = await repo.findOneByOrFail({ appointmentId: appt.id });
    expect(row).toMatchObject({
      status: 'delivered',
      osNumber: 'OS-000001',
      attempts: 1,
    });
  });

  it('retries 5xx with backoff and fails permanently on 4xx', async () => {
    if (!ds) return;
    const repo = ds.getRepository(OsDelivery);
    const a = await world();
    await a.outbox.enqueueOnRealizado(a.appt);
    respond = { status: 503, body: {} };
    await a.outbox.deliverDue();
    const retry = await repo.findOneByOrFail({ appointmentId: a.appt.id });
    expect(retry.status).toBe('pending');
    expect(retry.attempts).toBe(1);
    expect(retry.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000);

    const b = await world();
    await b.outbox.enqueueOnRealizado(b.appt);
    respond = { status: 401, body: {} };
    await b.outbox.deliverDue();
    const failed = await repo.findOneByOrFail({ appointmentId: b.appt.id });
    expect(failed).toMatchObject({ status: 'failed', lastError: 'HTTP 401' });
  });

  it('enqueues nothing when the integration is disabled', async () => {
    if (!ds) return;
    const { org, outbox, appt } = await world(false);
    await outbox.enqueueOnRealizado(appt);
    expect(
      await ds.getRepository(OsDelivery).countBy({ organizationId: org.id }),
    ).toBe(0);
  });
});
