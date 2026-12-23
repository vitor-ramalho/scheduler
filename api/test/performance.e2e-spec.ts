// Real Postgres (DATABASE_URL). Skips when unreachable; cleans up its own orgs.
// "Usar comissão" switch + the always-on "Atendimentos por profissional" report, over HTTP with the real AppModule.
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { config } from 'dotenv';
import { join } from 'path';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { Client } from '../src/clients/entities/client.entity';
import { CommissionEntry } from '../src/commissions/entities/commission-entry.entity';
import { DatabaseExceptionFilter } from '../src/common/filters/database-exception.filter';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';
import { User } from '../src/users/entities/user.entity';

config();

describe('commission switch + performance report (real Postgres)', () => {
  let ds: DataSource | null = null;
  let app: NestExpressApplication;
  const orgIds: string[] = [];
  const userIds: string[] = [];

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
      console.warn('Postgres unreachable: skipping performance tests');
      return;
    }
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({
        sendReceptionNotice: jest.fn(),
        sendAppointmentConfirmation: jest.fn(),
        sendProfessionalNotification: jest.fn(),
        sendAppointmentReminder: jest.fn(),
        sendAppointmentRescheduled: jest.fn(),
        sendCustomerNotice: jest.fn(),
      })
      .compile();
    app = mod.createNestApplication<NestExpressApplication>();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    app.useGlobalFilters(new DatabaseExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (!ds) return;
    if (userIds.length) await ds.getRepository(User).delete(userIds);
    if (orgIds.length) await ds.getRepository(Organization).delete(orgIds);
    await ds.destroy();
  });

  const http = () => request(app.getHttpServer());
  let slot = 0;

  async function world() {
    const d = ds!;
    const tag = `pf${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    const org = await d
      .getRepository(Organization)
      .save({ name: tag, slug: tag, enabled: true });
    orgIds.push(org.id);
    const mkUser = async (orgRole: 'admin' | 'staff') => {
      const u = await d.getRepository(User).save({
        email: `${orgRole}.${tag}@example.com`,
        firstName: orgRole,
        lastName: 'X',
        password: 'x',
        isActive: true,
        orgRole,
        organizationId: org.id,
      });
      userIds.push(u.id);
      const token = app
        .get(JwtService)
        .sign(
          { sub: u.id, email: u.email, organizationId: org.id },
          { secret: app.get(ConfigService).get<string>('app.jwt.secret') },
        );
      return { Authorization: `Bearer ${token}` };
    };
    const [bruno, carla] = await d.getRepository(Professional).save([
      { name: 'Bruno', organization: org },
      { name: 'Carla', organization: org },
    ]);
    const corte = await d
      .getRepository(Service)
      .save({ name: 'Corte', durationMin: 30, price: 50, organization: org });
    const livre = await d.getRepository(Service).save({
      name: 'Cortesia',
      durationMin: 30,
      price: null,
      organization: org,
    });
    const client = await d
      .getRepository(Client)
      .save({ name: 'Ana', phone: `1199${tag.slice(-7)}`, organization: org });
    const book = (professional: Professional, service: Service) => {
      slot += 1;
      const start = new Date(Date.UTC(2026, 11, 10, 11, 0) + slot * 3_600_000);
      return d.getRepository(Appointment).save({
        client,
        professional,
        service,
        organization: org,
        startDate: start,
        endDate: new Date(start.getTime() + 1_800_000),
      });
    };
    return {
      org,
      bruno,
      carla,
      corte,
      livre,
      book,
      admin: await mkUser('admin'),
      staff: await mkUser('staff'),
    };
  }

  type World = Awaited<ReturnType<typeof world>>;
  const setStatus = (w: World, id: string, status: string) =>
    http()
      .patch(`/api/appointments/${id}/status`)
      .set(w.admin)
      .send({ status })
      .expect((r) => {
        if (r.status !== 200)
          throw new Error(`${r.status} ${JSON.stringify(r.body)}`);
      });
  const report = async (w: World) =>
    (
      await http()
        .get('/api/performance')
        .query({ from: '2026-12-01', to: '2026-12-31' })
        .set(w.admin)
        .expect(200)
    ).body as {
      professionals: {
        professionalName: string;
        realizados: number;
        faltas: number;
        cancelados: number;
        revenueCents: number;
        averageTicketCents: number | null;
        unpriced: number;
        appointments: { appointmentId: string }[];
      }[];
      total: { realizados: number; revenueCents: number };
    };
  const entries = (w: World) =>
    ds!
      .getRepository(CommissionEntry)
      .find({ where: { organizationId: w.org.id } });

  it('switch OFF (default): no ledger entry, commission routes refused, but the report counts with the price snapshot', async () => {
    if (!ds) return;
    const w = await world();
    expect(
      (await http().get('/api/commissions/settings').set(w.admin).expect(200))
        .body,
    ).toEqual({ enabled: false, includeRetainedDeposit: false });
    for (const path of [
      'rules',
      'statement?from=2026-12-01&to=2026-12-31',
      'closings',
    ]) {
      const res = await http()
        .get(`/api/commissions/${path}`)
        .set(w.admin)
        .expect(409);
      expect((res.body as { code: string }).code).toBe('COMMISSION_DISABLED');
    }
    const a1 = await w.book(w.bruno, w.corte);
    const a2 = await w.book(w.bruno, w.corte);
    const a3 = await w.book(w.bruno, w.livre);
    const a4 = await w.book(w.carla, w.corte);
    await setStatus(w, a1.id, 'realizado');
    await setStatus(w, a2.id, 'faltou');
    await setStatus(w, a3.id, 'realizado');
    await setStatus(w, a4.id, 'cancelado');
    expect(await entries(w)).toEqual([]);
    expect(
      (await ds.getRepository(Appointment).findOneByOrFail({ id: a1.id }))
        .priceCents,
    ).toBe(5000);

    const r = await report(w);
    expect(r.professionals.map((p) => p.professionalName)).toEqual([
      'Bruno',
      'Carla',
    ]);
    expect(r.professionals[0]).toMatchObject({
      realizados: 2,
      faltas: 1,
      cancelados: 0,
      revenueCents: 5000,
      averageTicketCents: 5000,
      unpriced: 1,
    });
    expect(r.professionals[0].appointments).toHaveLength(3);
    expect(r.professionals[1]).toMatchObject({
      realizados: 0,
      cancelados: 1,
      revenueCents: 0,
    });
    expect(r.total).toMatchObject({ realizados: 2, revenueCents: 5000 });

    // leaving realizado drops the snapshot and the count
    await setStatus(w, a1.id, 'agendado');
    expect(
      (await ds.getRepository(Appointment).findOneByOrFail({ id: a1.id }))
        .priceCents,
    ).toBeNull();
    expect((await report(w)).total).toMatchObject({
      realizados: 1,
      revenueCents: 0,
    });
    await http()
      .get('/api/performance')
      .query({ from: '2026-12-01', to: '2026-12-31' })
      .set(w.staff)
      .expect(403);
  });

  it('OFF -> ON: no backfill; new realizado creates entries as before; OFF again keeps history', async () => {
    if (!ds) return;
    const w = await world();
    const before = await w.book(w.bruno, w.corte);
    await setStatus(w, before.id, 'realizado');
    await http()
      .put('/api/commissions/settings')
      .set(w.admin)
      .send({ enabled: true })
      .expect(200);
    await http()
      .put(`/api/commissions/rules/${w.bruno.id}`)
      .set(w.admin)
      .send({ enabled: true, defaultPercent: 40, overrides: [] })
      .expect(200);
    expect(await entries(w)).toEqual([]); // turning it on does not backfill

    const after = await w.book(w.bruno, w.corte);
    await setStatus(w, after.id, 'realizado');
    const e = await entries(w);
    expect(e.map((x) => [x.appointmentId, x.kind, x.amountCents])).toEqual([
      [after.id, 'servico', 2000],
    ]);

    await http()
      .put('/api/commissions/settings')
      .set(w.admin)
      .send({ enabled: false })
      .expect(200);
    await setStatus(w, after.id, 'cancelado'); // frozen ledger: no reversal while off
    expect(await entries(w)).toHaveLength(1);
    await http()
      .post('/api/commissions/adjustments')
      .set(w.admin)
      .send({
        professionalId: w.bruno.id,
        amountCents: 500,
        reason: 'bônus de meta',
      })
      .expect(409);
    // the report never depends on the ledger
    expect((await report(w)).total).toMatchObject({
      realizados: 1,
      revenueCents: 5000,
    });
  });

  it('report is isolated per organization', async () => {
    if (!ds) return;
    const a = await world();
    const b = await world();
    const ap = await a.book(a.bruno, a.corte);
    await setStatus(a, ap.id, 'realizado');
    const rb = await report(b);
    expect(rb.total).toMatchObject({ realizados: 0, revenueCents: 0 });
    expect(rb.professionals.flatMap((p) => p.appointments)).toEqual([]);
    expect((await report(a)).total).toMatchObject({
      realizados: 1,
      revenueCents: 5000,
    });
  });
});
