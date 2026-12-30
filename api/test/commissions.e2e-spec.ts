// Real Postgres (DATABASE_URL). Skips when Postgres is unreachable.
import { CommissionSettings } from '../src/commissions/entities/commission-settings.entity';
import { DepositService } from '../src/deposits/deposit.service';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { config } from 'dotenv';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { AppointmentsService } from '../src/appointments/appointments.service';
import {
  Appointment,
  AppointmentStatus,
} from '../src/appointments/entities/appointment.entity';
import { Client } from '../src/clients/entities/client.entity';
import { CommissionLedgerService } from '../src/commissions/commission-ledger.service';
import { CommissionsService } from '../src/commissions/commissions.service';
import { CommissionClosing } from '../src/commissions/entities/commission-closing.entity';
import { CommissionEntry } from '../src/commissions/entities/commission-entry.entity';
import { OsOutboxService } from '../src/integrations/os-outbox.service';
import { LoyaltyOutboxService } from '../src/integrations/loyalty-outbox.service';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';
import { User } from '../src/users/entities/user.entity';

config();

describe('Commissions (real Postgres)', () => {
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
      console.warn('Postgres unreachable: skipping commissions tests');
    }
  });

  afterAll(async () => {
    if (!ds) return;
    if (orgIds.length) {
      await ds.query(
        `DELETE FROM "users" WHERE "organizationId" = ANY($1::uuid[])`,
        [orgIds],
      );
      await ds.getRepository(Organization).delete(orgIds);
    }
    await ds.destroy();
  });

  let slot = 0;
  async function world() {
    const d = ds!;
    const tag = `cm${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    const org = await d
      .getRepository(Organization)
      .save({ name: tag, slug: tag, enabled: true });
    orgIds.push(org.id);
    // "Usar comissão" is OFF by default; these tests exercise the ledger, so it is turned on.
    await d
      .getRepository(CommissionSettings)
      .save({ organizationId: org.id, enabled: true });
    const admin = await d.getRepository(User).save({
      email: `${tag}@test.local`,
      firstName: 'Dona',
      lastName: 'Ana',
      password: 'x',
      isActive: true,
      organizationId: org.id,
      orgRole: 'admin',
    });
    const P = await d
      .getRepository(Professional)
      .save({ name: 'Pedro', organization: org });
    const Q = await d
      .getRepository(Professional)
      .save({ name: 'Quésia', organization: org });
    const S = await d
      .getRepository(Service)
      .save({ name: 'Corte', durationMin: 30, price: 45, organization: org });
    const S2 = await d.getRepository(Service).save({
      name: 'Barba',
      durationMin: 30,
      price: 33.33,
      organization: org,
    });
    const Free = await d
      .getRepository(Service)
      .save({ name: 'Cortesia', durationMin: 30, organization: org });
    const client = await d.getRepository(Client).save({
      name: 'Maria Cliente',
      phone: `1198${tag.slice(-7)}`,
      organization: org,
    });
    const appointments = new AppointmentsService(
      d.getRepository(Appointment),
      d.getRepository(Client),
      d.getRepository(Professional),
      d.getRepository(Service),
      {} as unknown as EmailService,
      { enqueueOnRealizado: jest.fn() } as unknown as OsOutboxService,
      { enqueue: () => Promise.resolve() } as unknown as LoyaltyOutboxService,
      new DepositService(
        d.getRepository(AppointmentDeposit),
        d,
        new CommissionLedgerService(d),
      ),
      new CommissionLedgerService(d),
    );
    const commissions = new CommissionsService(d);
    const ledger = new CommissionLedgerService(d);

    // Each appointment in its own hour on 2026-12-xx so nothing overlaps.
    const book = async (
      professional: Professional,
      service: Service | null,
      day = 10,
    ) => {
      slot += 1;
      const start = new Date(Date.UTC(2026, 11, day, 12, 0) + slot * 3_600_000);
      return d.getRepository(Appointment).save({
        client,
        professional,
        service,
        organization: org,
        startDate: start,
        endDate: new Date(start.getTime() + 1_800_000),
      });
    };
    const entries = (
      where: { appointmentId?: string; kind?: CommissionEntry['kind'] } = {},
    ) =>
      d.getRepository(CommissionEntry).find({
        where: { organizationId: org.id, ...where },
        order: { createdAt: 'ASC' },
      });
    const setStatus = (id: string, s: AppointmentStatus) =>
      appointments.updateStatus(id, org.id, s, {
        by: 'staff',
        actor: { type: 'user', userId: admin.id },
      });

    await commissions.updateRule(org.id, P.id, {
      enabled: true,
      defaultPercent: 40,
      overrides: [{ serviceId: S2.id, percent: 50 }],
    });
    await commissions.updateRule(org.id, Q.id, {
      enabled: true,
      defaultPercent: 30,
      overrides: [],
    });
    return {
      org,
      admin,
      P,
      Q,
      S,
      S2,
      Free,
      appointments,
      commissions,
      ledger,
      book,
      entries,
      setStatus,
    };
  }

  it('lists and validates rules within the org (AC1, AC2, AC4)', async () => {
    if (!ds) return;
    const a = await world();
    const b = await world();
    const rules = await a.commissions.listRules(a.org.id);
    expect(rules.find((r) => r.professionalId === a.P.id)).toEqual({
      professionalId: a.P.id,
      professionalName: 'Pedro',
      enabled: true,
      defaultPercent: 40,
      overrides: [{ serviceId: a.S2.id, percent: 50 }],
    });
    await expect(
      b.commissions.updateRule(b.org.id, a.P.id, {
        enabled: true,
        defaultPercent: 10,
        overrides: [],
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      b.commissions.updateRule(b.org.id, b.P.id, {
        enabled: true,
        defaultPercent: 10,
        overrides: [{ serviceId: a.S.id, percent: 1 }],
      }),
    ).rejects.toThrow(NotFoundException);
    // Rejected update left B's rule untouched.
    const bRule = (await b.commissions.listRules(b.org.id)).find(
      (r) => r.professionalId === b.P.id,
    );
    expect(bRule?.defaultPercent).toBe(40);
    expect(bRule?.overrides).toHaveLength(1);
  });

  it('creates one snapshot entry on realizado, with override and default (AC2, AC5, AC6)', async () => {
    if (!ds) return;
    const w = await world();
    const a1 = await w.book(w.P, w.S);
    const a2 = await w.book(w.P, w.S2);
    await w.setStatus(a1.id, 'realizado');
    await w.setStatus(a1.id, 'realizado');
    await Promise.all(
      [1, 2, 3, 4, 5].map(() => w.setStatus(a2.id, 'realizado')),
    );

    const [e1] = await w.entries({ appointmentId: a1.id });
    expect(e1).toMatchObject({
      kind: 'servico',
      professionalId: w.P.id,
      serviceId: w.S.id,
      serviceName: 'Corte',
      baseCents: 4500,
      bps: 4000,
      amountCents: 1800,
      createdByUserId: w.admin.id,
    });
    expect(new Date(e1.occurredAt).getTime()).toBe(
      new Date(a1.startDate).getTime(),
    );
    const e2 = await w.entries({ appointmentId: a2.id });
    expect(e2).toHaveLength(1);
    expect(e2[0]).toMatchObject({
      baseCents: 3333,
      bps: 5000,
      amountCents: 1667,
    }); // 1666.5 → up
  });

  it('reverses on leaving realizado and re-creates with current rules (AC7, AC8, AC14)', async () => {
    if (!ds) return;
    const w = await world();
    const a = await w.book(w.P, w.S);
    await w.setStatus(a.id, 'realizado');
    await w.setStatus(a.id, 'cancelado');
    await w.setStatus(a.id, 'cancelado');
    let list = await w.entries({ appointmentId: a.id });
    expect(list.map((e) => [e.kind, e.amountCents, e.baseCents])).toEqual([
      ['servico', 1800, 4500],
      ['estorno', -1800, -4500],
    ]);
    expect(list[0].reversedAt).not.toBeNull();
    expect(list[1].reversalOfId).toBe(list[0].id);
    expect(new Date(list[1].occurredAt).getTime()).toBe(
      new Date(list[0].occurredAt).getTime(),
    );

    await w.commissions.updateRule(w.org.id, w.P.id, {
      enabled: true,
      defaultPercent: 25,
      overrides: [],
    });
    await ds.getRepository(Service).update(w.S.id, { price: 60 });
    await w.setStatus(a.id, 'realizado');
    list = await w.entries({ appointmentId: a.id });
    expect(list.map((e) => [e.kind, e.amountCents])).toEqual([
      ['servico', 1800], // untouched snapshot
      ['estorno', -1800],
      ['servico', 1500], // 6000 × 25%
    ]);

    for (const s of ['faltou', 'agendado', 'confirmado'] as const) {
      await w.setStatus(a.id, 'realizado');
      await w.setStatus(a.id, s);
    }
    const live = await w.entries({ appointmentId: a.id });
    expect(live.reduce((t, e) => t + e.amountCents, 0)).toBe(0);
  });

  it('creates nothing for never-realizado appointments or a disabled professional (AC9, AC10)', async () => {
    if (!ds) return;
    const w = await world();
    for (const s of [
      'cancelado',
      'faltou',
      'agendado',
      'confirmado',
    ] as const) {
      await w.setStatus((await w.book(w.P, w.S)).id, s);
    }
    await w.commissions.updateRule(w.org.id, w.Q.id, {
      enabled: false,
      defaultPercent: 30,
      overrides: [],
    });
    await w.setStatus((await w.book(w.Q, w.S)).id, 'realizado');
    expect(await w.entries()).toHaveLength(0);
  });

  it('records base 0 for unpriced or service-less appointments, flagged noPrice (AC11)', async () => {
    if (!ds) return;
    const w = await world();
    await w.setStatus((await w.book(w.P, w.Free)).id, 'realizado');
    await w.setStatus((await w.book(w.P, null)).id, 'realizado');
    const st = await w.commissions.statement(
      w.org.id,
      '2026-12-01',
      '2026-12-31',
    );
    const p = st.professionals.find((x) => x.professionalId === w.P.id)!;
    expect(
      p.entries.map((e) => [e.baseCents, e.amountCents, e.noPrice]),
    ).toEqual([
      [0, 0, true],
      [0, 0, true],
    ]);
  });

  it('moves the entry when the professional changes on a realizado appointment (AC12)', async () => {
    if (!ds) return;
    const w = await world();
    const a = await w.book(w.P, w.S);
    await w.setStatus(a.id, 'realizado');
    await w.appointments.updateDetails(
      a.id,
      w.org.id,
      { professionalId: w.Q.id },
      w.admin.id,
    );
    const list = await w.entries({ appointmentId: a.id });
    expect(list.map((e) => [e.professionalId, e.kind, e.amountCents])).toEqual([
      [w.P.id, 'servico', 1800],
      [w.P.id, 'estorno', -1800],
      [w.Q.id, 'servico', 1350],
    ]);
  });

  it('converges on the last committed status under racing changes', async () => {
    if (!ds) return;
    const w = await world();
    const a = await w.book(w.P, w.S);
    await w.setStatus(a.id, 'realizado');
    await Promise.all([
      w.setStatus(a.id, 'cancelado'),
      w.setStatus(a.id, 'realizado'),
      w.setStatus(a.id, 'faltou'),
      w.setStatus(a.id, 'realizado'),
    ]);
    const { status } = await ds
      .getRepository(Appointment)
      .findOneByOrFail({ id: a.id });
    await w.setStatus(a.id, status); // what any later request would see
    const list = await w.entries({ appointmentId: a.id });
    const net = list.reduce((t, e) => t + e.amountCents, 0);
    expect(net).toBe(status === 'realizado' ? 1800 : 0);
    expect(
      list.filter((e) => e.kind === 'servico' && !e.reversedAt).length,
    ).toBe(status === 'realizado' ? 1 : 0);
  });

  it('statement, adjustment, closing lock and post-payment reversal (AC15–AC20)', async () => {
    if (!ds) return;
    const w = await world();
    const late = await w.book(w.P, w.S, 20); // November straggler
    await ds.getRepository(Appointment).update(late.id, {
      startDate: new Date(Date.UTC(2026, 10, 28, 13)),
      endDate: new Date(Date.UTC(2026, 10, 28, 14)),
    });
    const a1 = await w.book(w.P, w.S, 5);
    const a2 = await w.book(w.P, w.S2, 6);
    const q1 = await w.book(w.Q, w.S, 7);
    for (const id of [late.id, a1.id, a2.id, q1.id])
      await w.setStatus(id, 'realizado');
    await w.commissions.createAdjustment(w.org.id, w.admin.id, {
      professionalId: w.P.id,
      amountCents: -500,
      reason: 'Desconto produto',
      date: '2026-12-15',
    });

    const st = await w.commissions.statement(
      w.org.id,
      '2026-12-01',
      '2026-12-31',
    );
    const p = st.professionals.find((x) => x.professionalId === w.P.id)!;
    expect(p).toMatchObject({
      appointments: 3,
      baseCents: 4500 * 2 + 3333,
      commissionCents: 1800 * 2 + 1667,
      adjustmentsCents: -500,
      openCents: 1800 * 2 + 1667 - 500,
      paidCents: 0,
    });
    expect(p.entries.filter((e) => e.late)).toHaveLength(1);
    const adj = p.entries.find((e) => e.kind === 'ajuste')!;
    expect(adj).toMatchObject({
      reason: 'Desconto produto',
      createdByName: 'Dona Ana',
    });
    expect(p.entries.find((e) => e.kind === 'servico')!.clientName).toBe(
      'Maria Cliente',
    );

    // Two concurrent "mark paid" for P: exactly one wins.
    const pay = () =>
      w.commissions.createClosing(w.org.id, w.admin.id, {
        professionalId: w.P.id,
        from: '2026-12-01',
        to: '2026-12-31',
        paidAt: '2026-12-31',
        paymentMethod: 'pix',
      });
    const results = await Promise.allSettled([pay(), pay()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (r) => r.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);
    const closing = (
      results.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<
        Awaited<ReturnType<typeof pay>>
      >
    ).value;
    expect(closing).toMatchObject({
      totalCents: p.openCents,
      entryCount: 4,
      paidByUserId: w.admin.id,
    });
    await expect(pay()).rejects.toThrow(ConflictException);
    expect(
      await ds
        .getRepository(CommissionClosing)
        .countBy({ organizationId: w.org.id }),
    ).toBe(1);

    // Reversal after payment: the paid closing stays, the estorno is open for the next one.
    await w.setStatus(a1.id, 'cancelado');
    const detail = await w.commissions.getClosing(w.org.id, closing.id);
    expect(detail).toMatchObject({
      totalCents: p.openCents,
      openCents: 0,
      paidCents: p.openCents,
    });
    expect(detail.entries).toHaveLength(4);
    const estorno = (
      await w.entries({ appointmentId: a1.id, kind: 'estorno' })
    )[0];
    expect(estorno.closingId).toBeNull();
    expect(new Date(estorno.occurredAt).getTime()).toBeGreaterThan(
      Date.now() - 60_000,
    );

    const st2 = await w.commissions.statement(
      w.org.id,
      '2026-12-01',
      '2026-12-31',
    );
    const p2 = st2.professionals.find((x) => x.professionalId === w.P.id)!;
    expect(p2.paidCents).toBe(1800 + 1667 - 500); // paid in range; the November straggler is dated outside it
    expect(p2.openCents).toBe(-1800); // the estorno, to discount from the next payment
    const history = (await w.commissions.listClosings(w.org.id, w.P.id)) as {
      paidByName: string;
    }[];
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      paidByName: 'Dona Ana',
      paidAt: '2026-12-31',
      periodFrom: '2026-12-01',
      periodTo: '2026-12-31',
      paymentMethod: 'pix',
    });
    // Q is untouched by P's closing.
    expect(
      st2.professionals.find((x) => x.professionalId === w.Q.id)!.openCents,
    ).toBe(1350);
  });

  it('isolates every read and write between organizations (AC4, AC25)', async () => {
    if (!ds) return;
    const a = await world();
    const b = await world();
    const ap = await a.book(a.P, a.S);
    await a.setStatus(ap.id, 'realizado');
    await a.commissions.updateSettings(a.org.id, {
      includeRetainedDeposit: true,
    });
    const closing = await a.commissions.createClosing(a.org.id, a.admin.id, {
      professionalId: a.P.id,
      from: '2026-12-01',
      to: '2026-12-31',
      paidAt: '2026-12-31',
      paymentMethod: 'dinheiro',
    });

    const st = await b.commissions.statement(
      b.org.id,
      '2026-01-01',
      '2026-12-31',
    );
    expect(st.professionals.flatMap((p) => p.entries)).toHaveLength(0);
    expect(st.professionals.map((p) => p.professionalId)).not.toContain(a.P.id);
    expect(
      (await b.commissions.listRules(b.org.id)).map((r) => r.professionalId),
    ).not.toContain(a.P.id);
    expect(await b.commissions.listClosings(b.org.id)).toHaveLength(0);
    expect(await b.commissions.listClosings(b.org.id, a.P.id)).toHaveLength(0);
    await expect(
      b.commissions.getClosing(b.org.id, closing.id),
    ).rejects.toThrow(NotFoundException);
    await expect(
      b.commissions.createAdjustment(b.org.id, b.admin.id, {
        professionalId: a.P.id,
        amountCents: 100,
        reason: 'xxx',
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      b.commissions.createClosing(b.org.id, b.admin.id, {
        professionalId: a.P.id,
        from: '2026-12-01',
        to: '2026-12-31',
        paidAt: '2026-12-31',
        paymentMethod: 'pix',
      }),
    ).rejects.toThrow(NotFoundException);
    expect(await b.commissions.getSettings(b.org.id)).toEqual({
      enabled: true,
      includeRetainedDeposit: false,
    });
    // A status change addressed with B's org never touches A's ledger.
    await b.ledger.reconcile(b.org.id, ap.id);
    await expect(
      b.appointments.updateStatus(ap.id, b.org.id, 'cancelado'),
    ).rejects.toThrow(NotFoundException);
    expect(await a.entries({ appointmentId: ap.id })).toHaveLength(1);
    expect(await b.entries()).toHaveLength(0);
  });

  it('retained-deposit hook: no-op by default, one entry when enabled (AC23, AC24)', async () => {
    if (!ds) return;
    const w = await world();
    const ap = await w.book(w.P, w.S2);
    const input = {
      organizationId: w.org.id,
      appointmentId: ap.id,
      amountCents: 2000,
    };
    expect(await w.commissions.getSettings(w.org.id)).toEqual({
      enabled: true,
      includeRetainedDeposit: false,
    });
    await w.ledger.onDepositRetained(input);
    // Full status cycle with the setting on: nothing on this branch produces a sinal_retido entry.
    await w.commissions.updateSettings(w.org.id, {
      includeRetainedDeposit: true,
    });
    await w.setStatus(ap.id, 'faltou');
    expect(await w.entries()).toHaveLength(0);

    await w.ledger.onDepositRetained(input);
    await w.ledger.onDepositRetained(input);
    const list = await w.entries({ kind: 'sinal_retido' });
    expect(list).toHaveLength(1);
    const other = await world();
    await other.commissions.updateSettings(other.org.id, {
      includeRetainedDeposit: true,
    });
    await other.ledger.onDepositRetained({
      ...input,
      organizationId: other.org.id,
    });
    expect(await other.entries()).toHaveLength(0);
    expect(list[0]).toMatchObject({
      professionalId: w.P.id,
      serviceName: 'Barba',
      baseCents: 2000,
      bps: 5000,
      amountCents: 1000,
    });
  });

  it('does not block deleting the appointment; the snapshot stays without client data (AC26)', async () => {
    if (!ds) return;
    const w = await world();
    const ap = await w.book(w.P, w.S);
    await w.setStatus(ap.id, 'realizado');
    await ds.getRepository(Appointment).delete(ap.id);
    const [e] = await w.entries();
    expect(e).toMatchObject({
      appointmentId: null,
      amountCents: 1800,
      serviceName: 'Corte',
    });
    expect(Object.keys(e)).not.toContain('clientName');
  });
});
