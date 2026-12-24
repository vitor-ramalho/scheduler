// Real Postgres (DATABASE_URL). Skips when unreachable; every test uses its own orgs and cleans up.
// Boots the real AppModule and drives the public link over HTTP (no JWT), plus the panel routes.
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { config } from 'dotenv';
import { join } from 'path';
import * as request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { Client } from '../src/clients/entities/client.entity';
import { CommissionEntry } from '../src/commissions/entities/commission-entry.entity';
import { AuditLog } from '../src/common/audit/audit-log.entity';
import { DatabaseExceptionFilter } from '../src/common/filters/database-exception.filter';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';
import { crc16ccitt } from '../src/deposits/pix/pix-brcode';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';
import { User } from '../src/users/entities/user.entity';

config();

describe('public booking link + Pix deposit (real Postgres)', () => {
  let ds: DataSource | null = null;
  let app: NestExpressApplication;
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let ipSeq = 0;
  let phoneSeq = 0;
  const email = {
    sendReceptionNotice: jest.fn(),
    sendAppointmentConfirmation: jest.fn(),
    sendProfessionalNotification: jest.fn(),
    sendAppointmentReminder: jest.fn(),
    sendAppointmentRescheduled: jest.fn(),
    sendCustomerNotice: jest.fn(),
  };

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
      console.warn('Postgres unreachable: skipping public-booking tests');
      return;
    }
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue(email)
      .compile();
    app = mod.createNestApplication<NestExpressApplication>();
    app.setGlobalPrefix('api');
    app.set('trust proxy', 1);
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    app.useGlobalFilters(new DatabaseExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (!ds) return;
    if (userIds.length) await ds.getRepository(User).delete(userIds);
    if (orgIds.length) {
      await ds.getRepository(AuditLog).delete({ organizationId: In(orgIds) });
      await ds.getRepository(Organization).delete(orgIds);
    }
    await ds.destroy();
  });

  // Each call looks like a different visitor unless an ip is given (rate limits are per IP).
  const http = () => request(app.getHttpServer());
  const nextIp = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;
  const nextPhone = () =>
    `(11) 9${String(7000_0000 + ++phoneSeq).padStart(8, '0')}`;
  const pub = (path: string) => `/api/public/booking/${path}`;

  async function world(opts: { deposit?: boolean; pros?: number } = {}) {
    const d = ds!;
    const tag = `pb${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    const org = await d.getRepository(Organization).save({
      name: `Barbearia ${tag}`,
      slug: tag,
      enabled: true,
      address: 'Rua A, 1',
      phone: '(11) 3333-4444',
      settings: {
        reminders: { email: false, whatsapp: false, leadHours: [24] },
        whatsappBooking: false,
        booking: { publicEnabled: true },
        ...(opts.deposit && {
          deposit: {
            enabled: true,
            kind: 'fixed',
            value: 2000,
            deadlineMin: 15,
            refundMinNoticeH: 24,
            policyText: 'Devolvemos o sinal até 24 h antes.',
          },
        }),
      },
      ...(opts.deposit && {
        pixKeyType: 'evp' as const,
        pixKey: '123e4567-e12b-12d1-a456-426655440000',
        pixMerchantName: 'BARBEARIA EXEMPLO',
        pixCity: 'SAO PAULO',
      }),
    });
    orgIds.push(org.id);
    const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      start: '08:00',
      end: '20:00',
    }));
    const pros = await d.getRepository(Professional).save(
      Array.from({ length: opts.pros ?? 1 }, (_, i) => ({
        name: `Pro ${String.fromCharCode(65 + i)}`,
        organization: org,
        workingHours: hours,
      })),
    );
    const service = await d.getRepository(Service).save({
      name: 'Corte',
      durationMin: 30,
      price: 50,
      active: true,
      organization: org,
      professionals: pros,
    });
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
      return { id: u.id, auth: { Authorization: `Bearer ${token}` } };
    };
    return {
      org,
      pros,
      service,
      admin: await mkUser('admin'),
      staff: await mkUser('staff'),
    };
  }

  // A free start at least `minDaysAhead` local days ahead.
  async function freeStart(
    slug: string,
    serviceId: string,
    professionalId = 'any',
    minDaysAhead = 2,
  ) {
    const days = (
      await http()
        .get(pub(`${slug}/days`))
        .query({ serviceId, professionalId })
        .set('X-Forwarded-For', nextIp())
        .expect(200)
    ).body.days as string[];
    const min = new Date(Date.now() + minDaysAhead * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const date = days.find((x) => x >= min)!;
    const slots = (
      await http()
        .get(pub(`${slug}/slots`))
        .query({ serviceId, professionalId, date })
        .set('X-Forwarded-For', nextIp())
        .expect(200)
    ).body.slots as { start: string; professionalId: string }[];
    return { date, start: slots[0].start, slots };
  }

  const book = (slug: string, body: Record<string, unknown>, ip = nextIp()) =>
    http()
      .post(pub(`${slug}/bookings`))
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Ana Cliente',
        phone: nextPhone(),
        consent: true,
        professionalId: 'any',
        ...body,
      });

  it('AC2: same 404 for unknown slug, disabled org and link off', async () => {
    if (!ds) return;
    const w = await world();
    await http().get(pub(w.org.slug)).expect(200);
    const unknown = await http().get(pub('nao-existe-xyz')).expect(404);
    await ds.getRepository(Organization).update(w.org.id, { enabled: false });
    const disabled = await http().get(pub(w.org.slug)).expect(404);
    await ds.getRepository(Organization).update(w.org.id, {
      enabled: true,
      settings: { ...w.org.settings, booking: { publicEnabled: false } },
    });
    const off = await http().get(pub(w.org.slug)).expect(404);
    expect(disabled.body.message).toBe(unknown.body.message);
    expect(off.body.message).toBe(unknown.body.message);
  });

  it('AC1/5/7/12: full flow without deposit lands in the panel agenda as link_publico, no PII on the page', async () => {
    if (!ds) return;
    const w = await world();
    const profile = (await http().get(pub(w.org.slug)).expect(200)).body;
    expect(profile.services[0]).toMatchObject({
      name: 'Corte',
      durationMin: 30,
      price: 50,
    });
    expect(JSON.stringify(profile)).not.toMatch(/pixKey|email/);
    const { start } = await freeStart(w.org.slug, w.service.id);

    const res = await book(w.org.slug, {
      serviceId: w.service.id,
      start,
      email: 'ana@example.com',
    }).expect(201);
    expect(res.body.status).toBe('confirmado');
    expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // the booked start is no longer offered
    const again = (
      await http()
        .get(pub(`${w.org.slug}/slots`))
        .query({
          serviceId: w.service.id,
          professionalId: 'any',
          date: start.slice(0, 10),
        })
        .set('X-Forwarded-For', nextIp())
    ).body.slots;
    expect(again.map((s: { start: string }) => s.start)).not.toContain(start);

    const agenda = (
      await http().get('/api/appointments').set(w.admin.auth).expect(200)
    ).body;
    expect(agenda).toHaveLength(1);
    expect(agenda[0]).toMatchObject({
      source: 'link_publico',
      status: 'confirmado',
    });
    expect(agenda[0].publicToken).toBeUndefined();

    const page = await http()
      .get(pub(`r/${res.body.token}`))
      .set('X-Forwarded-For', nextIp())
      .expect(200);
    expect(page.headers['x-robots-tag']).toBe('noindex');
    expect(page.headers['referrer-policy']).toBe('no-referrer');
    const text = JSON.stringify(page.body);
    expect(text).not.toMatch(/ana@example\.com|Ana Cliente|9700/);
    expect(page.body).toMatchObject({
      status: 'confirmado',
      canChange: true,
      deposit: null,
    });
    expect(email.sendCustomerNotice).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'ana@example.com' }),
    );

    await http()
      .get(pub('r/' + 'x'.repeat(43)))
      .expect(404);
  });

  it('AC8: two simultaneous bookings for one slot: exactly one 201, one 409 SLOT_TAKEN', async () => {
    if (!ds) return;
    const w = await world();
    const { start } = await freeStart(w.org.slug, w.service.id, w.pros[0].id);
    const body = {
      serviceId: w.service.id,
      professionalId: w.pros[0].id,
      start,
    };
    const [a, b] = await Promise.all([
      book(w.org.slug, body),
      book(w.org.slug, body),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect([a, b].find((r) => r.status === 409)!.body.code).toBe('SLOT_TAKEN');
    expect(
      await ds
        .getRepository(Appointment)
        .count({ where: { organization: { id: w.org.id } } }),
    ).toBe(1);
  });

  it('AC9/10/11: duplicate phone+start, rate limit per IP, honeypot, invalid phone', async () => {
    if (!ds) return;
    const w = await world({ pros: 2 });
    const { start } = await freeStart(w.org.slug, w.service.id);
    const phone = nextPhone();
    await book(w.org.slug, { serviceId: w.service.id, start, phone }).expect(
      201,
    );
    const dup = await book(w.org.slug, {
      serviceId: w.service.id,
      start,
      phone,
    }).expect(409);
    expect(dup.body.code).toBe('DUPLICATE_BOOKING');

    await book(w.org.slug, {
      serviceId: w.service.id,
      start,
      website: 'http://spam',
    }).expect(400);
    const badPhone = await book(w.org.slug, {
      serviceId: w.service.id,
      start,
      phone: '(11) 3333-4444',
    }).expect(400);
    expect(badPhone.body.code).toBe('INVALID_PHONE');

    const ip = nextIp();
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      codes.push(
        (
          await book(
            w.org.slug,
            { serviceId: w.service.id, start: '2020-01-01T00:00:00.000Z' },
            ip,
          )
        ).status,
      );
    }
    expect(codes.slice(0, 5).every((c) => c !== 429)).toBe(true);
    expect(codes[5]).toBe(429);
  });

  it('AC31: a service of another organization is 404 on this slug', async () => {
    if (!ds) return;
    const a = await world();
    const b = await world();
    const { start } = await freeStart(b.org.slug, b.service.id);
    await book(a.org.slug, { serviceId: b.service.id, start }).expect(404);
    await http()
      .get(pub(`${a.org.slug}/days`))
      .query({ serviceId: b.service.id, professionalId: 'any' })
      .expect(404);
  });

  it('AC18-25: deposit flow, já paguei idempotent, double confirm = one payment, staff can confirm', async () => {
    if (!ds) return;
    const w = await world({ deposit: true });
    const profile = (await http().get(pub(w.org.slug)).expect(200)).body;
    expect(profile.deposit.policyText).toContain('24 h');
    const { start } = await freeStart(w.org.slug, w.service.id);
    const res = await book(w.org.slug, {
      serviceId: w.service.id,
      start,
    }).expect(201);
    expect(res.body.status).toBe('aguardando_sinal');

    const page = (
      await http()
        .get(pub(`r/${res.body.token}`))
        .expect(200)
    ).body;
    expect(page.deposit).toMatchObject({
      amountCents: 2000,
      status: 'aguardando',
      reported: false,
    });
    const code: string = page.deposit.brCode;
    expect(code).toContain('540520.00');
    expect(code).toContain('123e4567-e12b-12d1-a456-426655440000');
    expect(crc16ccitt(code.slice(0, -4))).toBe(code.slice(-4));

    const p1 = (
      await http()
        .post(pub(`r/${res.body.token}/paid`))
        .expect(200)
    ).body;
    expect(p1.deposit.reported).toBe(true);
    const notices = email.sendReceptionNotice.mock.calls.length;
    await http()
      .post(pub(`r/${res.body.token}/paid`))
      .expect(200);
    expect(email.sendReceptionNotice.mock.calls.length).toBe(notices);

    const [appt] = await ds
      .getRepository(Appointment)
      .find({ where: { organization: { id: w.org.id } } });
    const [c1, c2] = await Promise.all([
      http()
        .post(`/api/appointments/${appt.id}/deposit/confirm`)
        .set(w.staff.auth),
      http()
        .post(`/api/appointments/${appt.id}/deposit/confirm`)
        .set(w.admin.auth),
    ]);
    expect([c1.status, c2.status]).toEqual([200, 200]);
    const deposits = await ds
      .getRepository(AppointmentDeposit)
      .find({ where: { appointmentId: appt.id } });
    expect(deposits).toHaveLength(1);
    expect(deposits[0].status).toBe('pago');
    expect(
      await ds
        .getRepository(AuditLog)
        .count({ where: { entityId: appt.id, action: 'deposit.confirmed' } }),
    ).toBe(1);
    expect(
      (await ds.getRepository(Appointment).findOneByOrFail({ id: appt.id }))
        .status,
    ).toBe('confirmado');

    const agenda = (
      await http().get('/api/appointments').set(w.staff.auth).expect(200)
    ).body;
    expect(agenda[0].deposit).toMatchObject({
      amountCents: 2000,
      status: 'pago',
    });
  });

  it('AC24: an unpaid deposit past its deadline frees the slot (lazy expiry), customer is told', async () => {
    if (!ds) return;
    const w = await world({ deposit: true });
    const { start, date } = await freeStart(
      w.org.slug,
      w.service.id,
      w.pros[0].id,
    );
    const res = await book(w.org.slug, {
      serviceId: w.service.id,
      professionalId: w.pros[0].id,
      start,
      email: 'x@example.com',
    }).expect(201);
    const slotsOf = async () =>
      (
        (
          await http()
            .get(pub(`${w.org.slug}/slots`))
            .query({
              serviceId: w.service.id,
              professionalId: w.pros[0].id,
              date,
            })
            .set('X-Forwarded-For', nextIp())
        ).body.slots as { start: string }[]
      ).map((s) => s.start);
    expect(await slotsOf()).not.toContain(start);

    // a JS Date, like the app writes (timestamp columns hold the app's wall clock)
    await ds.query(
      `UPDATE "appointment_deposits" SET "deadlineAt" = $2 WHERE "organizationId" = $1`,
      [w.org.id, new Date(Date.now() - 3_600_000)],
    );
    expect(await slotsOf()).toContain(start);
    const page = (
      await http()
        .get(pub(`r/${res.body.token}`))
        .expect(200)
    ).body;
    expect(page.status).toBe('cancelado');
    expect(page.deposit).toMatchObject({ status: 'expirado', brCode: null });
    expect(
      await ds.getRepository(AuditLog).count({
        where: {
          organizationId: w.org.id,
          action: 'appointment.cancelled',
          actorType: 'system',
        },
      }),
    ).toBe(1);
  });

  it('já paguei pauses expiry with a cap, and a phone can hold only one such report', async () => {
    if (!ds) return;
    const w = await world({ deposit: true, pros: 2 });
    const { slots } = await freeStart(w.org.slug, w.service.id, 'any', 3);
    const phone = nextPhone();
    const r1 = await book(w.org.slug, {
      serviceId: w.service.id,
      start: slots[0].start,
      phone,
    }).expect(201);
    const r2 = await book(w.org.slug, {
      serviceId: w.service.id,
      start: slots[2].start,
      phone,
    }).expect(201);
    const before = Date.now();
    const paid = (
      await http()
        .post(pub(`r/${r1.body.token}/paid`))
        .expect(200)
    ).body;
    const deadline = new Date(paid.deposit.deadlineAt).getTime();
    // min(12 h after the report, 1 h before start): start is >= 3 days away, so ~12 h
    expect(deadline).toBeGreaterThan(before + 11 * 3_600_000);
    expect(deadline).toBeLessThan(before + 13 * 3_600_000);
    const pending = (
      await http()
        .get('/api/booking-settings/pending-deposits')
        .set(w.staff.auth)
        .expect(200)
    ).body;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      amountCents: 2000,
      clientName: 'Ana Cliente',
    });
    const second = await http()
      .post(pub(`r/${r2.body.token}/paid`))
      .expect(409);
    expect(second.body.code).toBe('REPORT_PENDING');

    // the old 15-min deadline passing does not release the reported one
    await ds.query(
      `UPDATE "appointment_deposits" d SET "deadlineAt" = $2 FROM "appointments" a WHERE a.id = d."appointmentId" AND a."publicToken" = $1`,
      [r2.body.token, new Date(Date.now() - 60_000)],
    );
    await http()
      .get(pub(`r/${r1.body.token}`))
      .expect(200);
    expect((await http().get(pub(`r/${r1.body.token}`))).body.status).toBe(
      'aguardando_sinal',
    );
    expect((await http().get(pub(`r/${r2.body.token}`))).body.status).toBe(
      'cancelado',
    );

    // panel releases the reported hold
    const appt = await ds
      .getRepository(Appointment)
      .findOneByOrFail({ publicToken: r1.body.token });
    await http()
      .post(`/api/appointments/${appt.id}/deposit/release`)
      .set(w.staff.auth)
      .expect(200);
    expect((await http().get(pub(`r/${r1.body.token}`))).body.status).toBe(
      'cancelado',
    );
  });

  it('AC13/26/27: customer cancel refunds with notice, staff cancel refunds, no-show retains; admin-only resolve', async () => {
    if (!ds) return;
    const w = await world({ deposit: true, pros: 3 });
    const { slots } = await freeStart(w.org.slug, w.service.id, 'any', 3);
    const tokens: string[] = [];
    for (const s of slots.slice(0, 3)) {
      tokens.push(
        (
          await book(w.org.slug, {
            serviceId: w.service.id,
            start: s.start,
          }).expect(201)
        ).body.token,
      );
    }
    const ids: string[] = [];
    for (const t of tokens) {
      const a = await ds
        .getRepository(Appointment)
        .findOneByOrFail({ publicToken: t });
      ids.push(a.id);
      await http()
        .post(`/api/appointments/${a.id}/deposit/confirm`)
        .set(w.staff.auth)
        .expect(200);
    }
    // customer, 3 days ahead with a 24 h policy -> devolvido
    const c = (
      await http()
        .post(pub(`r/${tokens[0]}/cancel`))
        .expect(200)
    ).body;
    expect(c).toMatchObject({
      status: 'cancelado',
      deposit: { status: 'devolvido' },
    });
    // staff cancel -> devolvido; no-show -> retido
    await http()
      .patch(`/api/appointments/${ids[1]}/status`)
      .set(w.admin.auth)
      .send({ status: 'cancelado' })
      .expect(200);
    await http()
      .patch(`/api/appointments/${ids[2]}/status`)
      .set(w.admin.auth)
      .send({ status: 'faltou' })
      .expect(200);
    const dep = async (id: string) =>
      (
        await ds!
          .getRepository(AppointmentDeposit)
          .findOneByOrFail({ appointmentId: id })
      ).status;
    expect(await dep(ids[1])).toBe('devolvido');
    expect(await dep(ids[2])).toBe('retido');
    // no-show undone by going back to confirmado: paid again, not stuck as retido
    await http()
      .patch(`/api/appointments/${ids[2]}/status`)
      .set(w.admin.auth)
      .send({ status: 'confirmado' })
      .expect(200);
    expect(await dep(ids[2])).toBe('pago');
    await http()
      .patch(`/api/appointments/${ids[2]}/status`)
      .set(w.admin.auth)
      .send({ status: 'faltou' })
      .expect(200);
    expect(await dep(ids[2])).toBe('retido');
    // aguardando_sinal can not be set by hand
    await http()
      .patch(`/api/appointments/${ids[1]}/status`)
      .set(w.admin.auth)
      .send({ status: 'aguardando_sinal' })
      .expect(400);

    await http()
      .post(`/api/appointments/${ids[1]}/deposit/resolve`)
      .set(w.staff.auth)
      .send({ to: 'retido', reason: 'x' })
      .expect(403);
    await http()
      .post(`/api/appointments/${ids[1]}/deposit/resolve`)
      .set(w.admin.auth)
      .send({ to: 'retido', reason: ' ' })
      .expect(400);
    await http()
      .post(`/api/appointments/${ids[1]}/deposit/resolve`)
      .set(w.admin.auth)
      .send({ to: 'retido', reason: 'cliente pediu' })
      .expect(200);
    expect(await dep(ids[1])).toBe('retido');

    const today = new Date().toISOString().slice(0, 10);
    const report = (
      await http()
        .get('/api/booking-settings/report')
        .query({ from: today, to: today })
        .set(w.staff.auth)
        .expect(200)
    ).body;
    expect(report).toMatchObject({
      receivedCents: 6000,
      receivedCount: 3,
      retainedCents: 4000,
      retainedCount: 2,
      refundedCents: 2000,
      refundedCount: 1,
    });

    const cancelAudit = await ds.getRepository(AuditLog).find({
      where: { organizationId: w.org.id, action: 'appointment.cancelled' },
    });
    expect(cancelAudit.map((x) => x.actorType).sort()).toEqual([
      'customer',
      'user',
    ]);
  });

  it('integration: retained deposit feeds the commission only when the setting is on; devolvido reverses it', async () => {
    if (!ds) return;
    const w = await world({ deposit: true, pros: 2 });
    await http()
      .put('/api/commissions/settings')
      .set(w.admin.auth)
      .send({ enabled: true })
      .expect(200);
    for (const p of w.pros) {
      await http()
        .put(`/api/commissions/rules/${p.id}`)
        .set(w.admin.auth)
        .send({ enabled: true, defaultPercent: 50, overrides: [] })
        .expect(200);
    }
    const { slots } = await freeStart(w.org.slug, w.service.id, 'any', 3);
    const ids: string[] = [];
    for (const s of slots.slice(0, 2)) {
      const { token } = (
        await book(w.org.slug, {
          serviceId: w.service.id,
          start: s.start,
        }).expect(201)
      ).body as { token: string };
      const a = await ds
        .getRepository(Appointment)
        .findOneByOrFail({ publicToken: token });
      await http()
        .post(`/api/appointments/${a.id}/deposit/confirm`)
        .set(w.staff.auth)
        .expect(200);
      ids.push(a.id);
    }
    const entries = (appointmentId: string) =>
      ds!.getRepository(CommissionEntry).find({
        where: { organizationId: w.org.id, appointmentId },
        order: { createdAt: 'ASC' },
      });
    const noShow = (id: string) =>
      http()
        .patch(`/api/appointments/${id}/status`)
        .set(w.admin.auth)
        .send({ status: 'faltou' })
        .expect(200);

    // setting OFF (default): retido, but no commission entry
    await noShow(ids[0]);
    expect(await entries(ids[0])).toEqual([]);

    // setting ON: one sinal_retido entry, 50% of the R$ 20 deposit, idempotent on repeat
    await http()
      .put('/api/commissions/settings')
      .set(w.admin.auth)
      .send({ includeRetainedDeposit: true })
      .expect(200);
    await noShow(ids[1]);
    await noShow(ids[1]);
    let e = await entries(ids[1]);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({
      kind: 'sinal_retido',
      baseCents: 2000,
      amountCents: 1000,
      reversedAt: null,
    });

    // admin switches to devolvido: entry reversed; back to retido: a fresh live entry
    const resolve = (to: string) =>
      http()
        .post(`/api/appointments/${ids[1]}/deposit/resolve`)
        .set(w.admin.auth)
        .send({ to, reason: 'revisão' })
        .expect(200);
    await resolve('devolvido');
    e = await entries(ids[1]);
    expect(
      e.map((x) => [x.kind, x.amountCents, x.reversedAt === null]),
    ).toEqual([
      ['sinal_retido', 1000, false],
      ['estorno', -1000, true],
    ]);
    await resolve('retido');
    e = await entries(ids[1]);
    expect(
      e.filter((x) => x.kind === 'sinal_retido' && x.reversedAt === null),
    ).toHaveLength(1);
    expect(e.reduce((sum, x) => sum + x.amountCents, 0)).toBe(1000);
  });

  it('integration: a no-show corrected to realizado puts the deposit back to pago and keeps only the service commission', async () => {
    if (!ds) return;
    const w = await world({ deposit: true });
    await http()
      .put('/api/commissions/settings')
      .set(w.admin.auth)
      .send({ enabled: true })
      .expect(200);
    await http()
      .put(`/api/commissions/rules/${w.pros[0].id}`)
      .set(w.admin.auth)
      .send({ enabled: true, defaultPercent: 50, overrides: [] })
      .expect(200);
    await http()
      .put('/api/commissions/settings')
      .set(w.admin.auth)
      .send({ includeRetainedDeposit: true })
      .expect(200);
    const { start } = await freeStart(w.org.slug, w.service.id, 'any', 3);
    const { token } = (
      await book(w.org.slug, { serviceId: w.service.id, start }).expect(201)
    ).body as { token: string };
    const a = await ds
      .getRepository(Appointment)
      .findOneByOrFail({ publicToken: token });
    await http()
      .post(`/api/appointments/${a.id}/deposit/confirm`)
      .set(w.staff.auth)
      .expect(200);
    const setStatus = (status: string) =>
      http()
        .patch(`/api/appointments/${a.id}/status`)
        .set(w.admin.auth)
        .send({ status })
        .expect(200);
    const entries = () =>
      ds!.getRepository(CommissionEntry).find({
        where: { organizationId: w.org.id, appointmentId: a.id },
        order: { createdAt: 'ASC' },
      });
    const deposit = () =>
      ds!
        .getRepository(AppointmentDeposit)
        .findOneByOrFail({ appointmentId: a.id });

    await setStatus('faltou');
    expect((await deposit()).status).toBe('retido');
    expect((await entries()).map((x) => [x.kind, x.amountCents])).toEqual([
      ['sinal_retido', 1000],
    ]);

    await setStatus('realizado');
    await setStatus('realizado'); // idempotent
    expect(await deposit()).toMatchObject({ status: 'pago', resolvedAt: null });
    const e = await entries();
    const live = e.filter((x) => x.reversedAt === null);
    expect(live.map((x) => [x.kind, x.amountCents]).sort()).toEqual([
      ['estorno', -1000],
      ['servico', 2500], // 50% of R$ 50
    ]);
    expect(e.reduce((sum, x) => sum + x.amountCents, 0)).toBe(2500);
    const audits = await ds.getRepository(AuditLog).find({
      where: { organizationId: w.org.id, action: 'deposit.pago' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorType: 'user',
      actorUserId: w.admin.id,
      data: { from: 'retido', reason: 'corrigido para realizado' },
    });
  });

  it('AC13: reschedule through the token; too late = 409 TOO_LATE', async () => {
    if (!ds) return;
    const w = await world();
    const { slots, date } = await freeStart(
      w.org.slug,
      w.service.id,
      w.pros[0].id,
      3,
    );
    const res = await book(w.org.slug, {
      serviceId: w.service.id,
      professionalId: w.pros[0].id,
      start: slots[0].start,
    }).expect(201);
    const t = res.body.token as string;
    // its own slot (overlapping the next start) does not block the move
    const offered = (
      await http()
        .get(pub(`r/${t}/slots`))
        .query({ date })
        .expect(200)
    ).body.slots.map((s: { start: string }) => s.start);
    expect(offered).toContain(slots[1].start);
    const moved = (
      await http()
        .post(pub(`r/${t}/reschedule`))
        .send({ start: slots[1].start })
        .expect(200)
    ).body;
    expect(moved.start).toBe(slots[1].start);
    expect(
      await ds.getRepository(AuditLog).count({
        where: {
          organizationId: w.org.id,
          action: 'appointment.rescheduled',
        },
      }),
    ).toBe(1);

    await ds.getRepository(Organization).update(w.org.id, {
      settings: {
        ...w.org.settings,
        booking: { publicEnabled: true, cancelMinNoticeH: 168 },
      },
    });
    const late = (
      await http()
        .get(pub(`r/${t}`))
        .expect(200)
    ).body;
    expect(late.canChange).toBe(false);
    expect(
      (
        await http()
          .post(pub(`r/${t}/cancel`))
          .expect(409)
      ).body.code,
    ).toBe('TOO_LATE');
  });

  it('AC3/17/19: settings: slug rules, staff 403, Pix key validation, deposit needs Pix', async () => {
    if (!ds) return;
    const a = await world();
    const b = await world();
    const patch = (auth: Record<string, string>, body: object) =>
      http().patch('/api/booking-settings').set(auth).send(body);
    await patch(a.staff.auth, { bufferMin: 10 }).expect(403);
    expect(
      (await patch(a.admin.auth, { slug: 'Admin' }).expect(400)).body.code,
    ).toBe('INVALID_SLUG');
    expect(
      (await patch(a.admin.auth, { slug: 'dashboard' }).expect(400)).body.code,
    ).toBe('INVALID_SLUG');
    expect(
      (await patch(a.admin.auth, { slug: b.org.slug }).expect(409)).body.code,
    ).toBe('SLUG_TAKEN');
    expect(
      (
        await patch(a.admin.auth, {
          deposit: { enabled: true, value: 1000 },
        }).expect(400)
      ).body.code,
    ).toBe('DEPOSIT_NEEDS_PIX');
    expect(
      (
        await patch(a.admin.auth, {
          pix: {
            keyType: 'cpf',
            key: '111.111.111-11',
            merchantName: 'X',
            city: 'Y',
          },
        }).expect(400)
      ).body.code,
    ).toBe('INVALID_PIX_KEY');
    const ok = (
      await patch(a.admin.auth, {
        slug: `${a.org.slug}-novo`,
        bufferMin: 10,
        pix: {
          keyType: 'cpf',
          key: '529.982.247-25',
          merchantName: 'Barbearia São João',
          city: 'São Paulo',
        },
        deposit: { enabled: true, kind: 'percent', value: 30 },
      }).expect(200)
    ).body;
    expect(ok).toMatchObject({
      slug: `${a.org.slug}-novo`,
      booking: { bufferMin: 10, publicEnabled: true },
      deposit: { enabled: true, kind: 'percent', value: 30 },
    });
    expect(ok.pix).toMatchObject({
      key: '52998224725',
      merchantName: 'BARBEARIA SAO JOAO',
      city: 'SAO PAULO',
    });
    // reminder settings survive (same jsonb)
    const org = await ds
      .getRepository(Organization)
      .findOneByOrFail({ id: a.org.id });
    expect(org.settings.reminders).toBeDefined();
    await http().get(pub(a.org.slug)).expect(404); // old slug stops answering
    await http()
      .get(pub(`${a.org.slug}-novo`))
      .expect(200);
  });

  it('AC32/34: anonymize (admin only) and metrics by origin / no-show with and without deposit', async () => {
    if (!ds) return;
    const w = await world({ deposit: true, pros: 2 });
    const { slots } = await freeStart(w.org.slug, w.service.id, 'any', 2);
    const res = await book(w.org.slug, {
      serviceId: w.service.id,
      start: slots[0].start,
      email: 'del@example.com',
    }).expect(201);
    const appt = await ds.getRepository(Appointment).findOneOrFail({
      where: { publicToken: res.body.token },
      relations: ['client'],
    });
    await http()
      .post(`/api/clients/${appt.client.id}/anonymize`)
      .set(w.staff.auth)
      .expect(403);
    await http()
      .post(`/api/clients/${appt.client.id}/anonymize`)
      .set(w.admin.auth)
      .expect(200);
    const c = await ds
      .getRepository(Client)
      .findOneByOrFail({ id: appt.client.id });
    expect(c).toMatchObject({
      name: 'Cliente removido',
      email: null,
      waId: null,
      whatsappConsentAt: null,
    });
    // exact value: a uuid can contain 8 digits in a row, so a "no phone-like digits" regex was flaky (~5%)
    expect(c.phone).toBe(`removido-${appt.client.id}`);
    expect(
      await ds.getRepository(Appointment).count({ where: { id: appt.id } }),
    ).toBe(1);

    const today = new Date().toISOString().slice(0, 10);
    const in7 = new Date(Date.now() + 7 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await http()
      .post(`/api/appointments/${appt.id}/deposit/confirm`)
      .set(w.staff.auth)
      .expect(200);
    await http()
      .patch(`/api/appointments/${appt.id}/status`)
      .set(w.admin.auth)
      .send({ status: 'faltou' })
      .expect(200);
    const m = (
      await http()
        .get('/api/booking-settings/metrics')
        .query({ from: today, to: in7 })
        .set(w.staff.auth)
        .expect(200)
    ).body;
    expect(m.bySource).toMatchObject({
      link_publico: 1,
      agenda: 0,
      whatsapp: 0,
    });
    expect(m.noShow).toMatchObject({
      withDeposit: 1,
      withDepositNoShow: 1,
      withDepositRate: 1,
      withoutDeposit: 0,
      withoutDepositRate: null,
    });
    expect(typeof m.medianMinutesToPay).toBe('number');
  });
});
