import { CommissionLedgerService } from '../commissions/commission-ledger.service';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  Appointment,
  AppointmentStatus,
} from '../appointments/entities/appointment.entity';
import { Actor, audit, SYSTEM } from '../common/audit/audit';
import {
  depositSettings,
  Organization,
} from '../organizations/entities/organization.entity';
import {
  AppointmentDeposit,
  DepositStatus,
} from './entities/appointment-deposit.entity';
import { buildPixBrCode, normalizePixText, txidFromId } from './pix/pix-brcode';

const HOUR = 3_600_000;
// "Já paguei" pauses the expiry, capped (Stakeholder 2026-12-23): min(12 h after, 1 h before start).
export const REPORTED_HOLD_MS = 12 * HOUR;
export const REPORTED_BEFORE_START_MS = HOUR;

export class DepositError extends ConflictException {
  constructor(code: string, message: string) {
    super({ statusCode: 409, code, message });
  }
}

/** Org ready to charge: deposit on + a valid Pix key, name and city. */
export const canCharge = (o: Organization) =>
  depositSettings(o).enabled &&
  !!o.pixKey &&
  !!o.pixMerchantName &&
  !!o.pixCity;

export function reportedDeadline(now: Date, start: Date, current: Date) {
  const cap = Math.min(
    now.getTime() + REPORTED_HOLD_MS,
    start.getTime() - REPORTED_BEFORE_START_MS,
  );
  // Reporting never shortens the hold the customer already had.
  return new Date(Math.max(current.getTime(), cap));
}

/** Customer cancellation keeps the deposit refundable only with enough notice. */
export const customerCancelOutcome = (
  start: Date,
  now: Date,
  refundMinNoticeH: number,
): DepositStatus =>
  start.getTime() - now.getTime() >= refundMinNoticeH * HOUR
    ? 'devolvido'
    : 'retido';

@Injectable()
export class DepositService {
  constructor(
    @InjectRepository(AppointmentDeposit)
    private readonly deposits: Repository<AppointmentDeposit>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly commissions: CommissionLedgerService,
  ) {}

  // Commission follows the deposit in the same transaction: retido adds the entry, back to devolvido reverses it.
  private syncCommission(
    em: EntityManager,
    d: AppointmentDeposit,
    actor: Actor,
  ) {
    const input = {
      organizationId: d.organizationId,
      appointmentId: d.appointmentId,
      amountCents: d.amountCents,
      actorUserId: actor.userId ?? null,
    };
    if (d.status === 'retido')
      return this.commissions.onDepositRetained(input, em);
    // devolvido, or pago again after a corrected no-show: the retained-deposit entry no longer applies
    if (d.status === 'devolvido' || d.status === 'pago')
      return this.commissions.onDepositRefunded(input, em);
  }

  forAppointment(organizationId: string, appointmentId: string) {
    return this.deposits.findOne({ where: { organizationId, appointmentId } });
  }

  /** Opens the (single) deposit of a fresh appointment. UNIQUE(appointmentId) makes a second one fail. */
  async open(
    org: Organization,
    appointment: Pick<Appointment, 'id' | 'startDate'>,
    amountCents: number,
    now = new Date(),
  ) {
    const cfg = depositSettings(org);
    const id = randomUUID();
    const brCode = buildPixBrCode({
      key: org.pixKey as string,
      name: normalizePixText(org.pixMerchantName as string, 25),
      city: normalizePixText(org.pixCity as string, 15),
      amountCents,
      txid: txidFromId(id),
    });
    const deadline = Math.min(
      now.getTime() + cfg.deadlineMin * 60_000,
      new Date(appointment.startDate).getTime(),
    );
    return this.deposits.save(
      this.deposits.create({
        id,
        organizationId: org.id,
        appointmentId: appointment.id,
        amountCents,
        status: 'aguardando',
        deadlineAt: new Date(deadline),
        brCode,
        refundMinNoticeH: cfg.refundMinNoticeH,
        policyText: cfg.policyText,
        // app clock, like confirmedAt: "time to pay" must not mix it with the DB clock (timestamp w/o tz)
        createdAt: now,
      }),
    );
  }

  /** Customer tapped "já paguei". Idempotent; at most one such pending report per client. */
  async reportPaid(appointment: Appointment, now = new Date()) {
    return this.ds.transaction(async (em) => {
      const d = await em.findOne(AppointmentDeposit, {
        where: { appointmentId: appointment.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!d) throw new NotFoundException('Deposit not found');
      if (d.status !== 'aguardando' || d.customerReportedAt)
        return { deposit: d, changed: false };
      const other = await em
        .createQueryBuilder(AppointmentDeposit, 'd')
        .innerJoin('d.appointment', 'a')
        .where('d."organizationId" = :org', { org: d.organizationId })
        .andWhere('a."clientId" = :client', { client: appointment.client.id })
        .andWhere(`d.status = 'aguardando'`)
        .andWhere('d."customerReportedAt" IS NOT NULL')
        .andWhere('d.id <> :id', { id: d.id })
        .getCount();
      if (other > 0) {
        throw new DepositError(
          'REPORT_PENDING',
          'Another booking of this phone is already waiting for confirmation',
        );
      }
      d.customerReportedAt = now;
      d.deadlineAt = reportedDeadline(
        now,
        new Date(appointment.startDate),
        d.deadlineAt,
      );
      await em.save(d);
      await audit(
        em,
        d.organizationId,
        { type: 'customer' },
        'deposit.reported',
        { type: 'appointment', id: appointment.id },
      );
      return { deposit: d, changed: true };
    });
  }

  /** Panel confirmation. Conditional UPDATE: two taps or two tabs record one payment. */
  async confirm(
    organizationId: string,
    appointmentId: string,
    actor: Actor,
    now = new Date(),
  ) {
    return this.ds.transaction(async (em) => {
      const rows = await em.query<[unknown[], number]>(
        `UPDATE "appointment_deposits"
            SET "status" = 'pago', "confirmedAt" = $3, "confirmedByUserId" = $4, "confirmMethod" = 'manual', "updatedAt" = now()
          WHERE "appointmentId" = $1 AND "organizationId" = $2 AND "status" = 'aguardando'
          RETURNING "id"`,
        [appointmentId, organizationId, now, actor.userId ?? null],
      );
      const d = await em.findOne(AppointmentDeposit, {
        where: { appointmentId, organizationId },
      });
      if (!d) throw new NotFoundException('Deposit not found');
      if (rows[1] === 0) {
        if (d.status === 'pago') return { deposit: d, changed: false };
        throw new DepositError('DEPOSIT_NOT_PENDING', `Deposit is ${d.status}`);
      }
      await em.query(
        `UPDATE "appointments" SET "status" = 'confirmado', "updatedAt" = now() WHERE "id" = $1 AND "status" = 'aguardando_sinal'`,
        [appointmentId],
      );
      await audit(
        em,
        organizationId,
        actor,
        'deposit.confirmed',
        { type: 'appointment', id: appointmentId },
        { amountCents: d.amountCents },
      );
      return { deposit: d, changed: true };
    });
  }

  /** Panel releases a pending hold (e.g. "já paguei" that never arrived): slot becomes free. */
  async release(organizationId: string, appointmentId: string, actor: Actor) {
    return this.ds.transaction(async (em) => {
      const rows = await em.query<[unknown[], number]>(
        `UPDATE "appointment_deposits" SET "status" = 'expirado', "updatedAt" = now()
          WHERE "appointmentId" = $1 AND "organizationId" = $2 AND "status" = 'aguardando' RETURNING "id"`,
        [appointmentId, organizationId],
      );
      if (rows[1] === 0)
        throw new DepositError('DEPOSIT_NOT_PENDING', 'Deposit is not pending');
      await em.query(
        `UPDATE "appointments" SET "status" = 'cancelado', "updatedAt" = now() WHERE "id" = $1 AND "status" = 'aguardando_sinal'`,
        [appointmentId],
      );
      await audit(em, organizationId, actor, 'deposit.released', {
        type: 'appointment',
        id: appointmentId,
      });
      return em.findOneOrFail(AppointmentDeposit, {
        where: { appointmentId },
      });
    });
  }

  /** Admin switches a settled deposit between devolvido and retido, with a mandatory reason. */
  async resolve(
    organizationId: string,
    appointmentId: string,
    to: 'devolvido' | 'retido',
    reason: string,
    actor: Actor,
    now = new Date(),
  ) {
    return this.ds.transaction(async (em) => {
      const d = await em.findOne(AppointmentDeposit, {
        where: { appointmentId, organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!d) throw new NotFoundException('Deposit not found');
      if (!['devolvido', 'retido'].includes(d.status)) {
        throw new DepositError(
          'DEPOSIT_NOT_SETTLED',
          'Only a refunded or retained deposit can be switched',
        );
      }
      if (d.status === to) return d;
      const from = d.status;
      Object.assign(d, {
        status: to,
        resolvedAt: now,
        resolvedByUserId: actor.userId ?? null,
        resolutionReason: reason,
      });
      await em.save(d);
      await audit(
        em,
        organizationId,
        actor,
        'deposit.resolved',
        { type: 'appointment', id: appointmentId },
        { from, to, reason },
      );
      await this.syncCommission(em, d, actor);
      return d;
    });
  }

  /**
   * Appointment status changed (panel, customer link or system). Applies the deposit policy:
   * no-show keeps the deposit; staff cancel refunds; customer cancel depends on the notice.
   */
  async onAppointmentStatus(
    em: EntityManager,
    appointment: Pick<Appointment, 'id' | 'startDate'>,
    status: AppointmentStatus,
    by: 'staff' | 'customer',
    actor: Actor,
    now = new Date(),
  ) {
    const d = await em.findOne(AppointmentDeposit, {
      where: { appointmentId: appointment.id },
    });
    if (!d) return null;
    let next: DepositStatus | null = null;
    if (d.status === 'pago' && status === 'faltou') next = 'retido';
    if (d.status === 'pago' && status === 'cancelado') {
      next =
        by === 'staff'
          ? 'devolvido'
          : customerCancelOutcome(
              new Date(appointment.startDate),
              now,
              d.refundMinNoticeH,
            );
    }
    // Cancelled before paying: the charge simply lapses.
    if (d.status === 'aguardando' && status === 'cancelado') next = 'expirado';
    // No-show corrected (back to realizado, confirmado or agendado): the deposit is paid again
    // and abates the total; a later cancel then follows the normal refund rule.
    const corrected =
      d.status === 'retido' &&
      (status === 'realizado' ||
        status === 'confirmado' ||
        status === 'agendado');
    if (corrected) next = 'pago';
    if (!next) return d;
    const from = d.status;
    Object.assign(
      d,
      corrected
        ? {
            status: next,
            resolvedAt: null,
            resolvedByUserId: null,
            resolutionReason: null,
          }
        : {
            status: next,
            ...(next !== 'expirado' && {
              resolvedAt: now,
              resolvedByUserId: actor.userId ?? null,
            }),
          },
    );
    await em.save(d);
    await audit(
      em,
      d.organizationId,
      actor,
      `deposit.${next}`,
      { type: 'appointment', id: appointment.id },
      { from, by, ...(corrected && { reason: 'corrigido para realizado' }) },
    );
    await this.syncCommission(em, d, actor);
    return d;
  }

  /** Expires unpaid deposits past their deadline and frees their slots. Safe to run concurrently. */
  async expireDue(now = new Date(), organizationId?: string) {
    return this.ds.transaction(async (em) => {
      const rows = await em.query<
        [{ appointmentId: string; organizationId: string }[], number]
      >(
        `WITH d AS (
           UPDATE "appointment_deposits" SET "status" = 'expirado', "updatedAt" = now()
            WHERE "status" = 'aguardando' AND "deadlineAt" < $1 ${organizationId ? 'AND "organizationId" = $2' : ''}
            RETURNING "appointmentId", "organizationId"
         )
         UPDATE "appointments" a SET "status" = 'cancelado', "updatedAt" = now()
           FROM d WHERE a."id" = d."appointmentId" AND a."status" = 'aguardando_sinal'
         RETURNING a."id" AS "appointmentId", d."organizationId" AS "organizationId"`,
        organizationId ? [now, organizationId] : [now],
      );
      const expired = rows[0];
      for (const e of expired) {
        await audit(
          em,
          e.organizationId,
          SYSTEM,
          'appointment.cancelled',
          { type: 'appointment', id: e.appointmentId },
          { reason: 'deposit_expired' },
        );
      }
      return expired;
    });
  }

  /** Period totals in cents: received (by confirmation date), retained and refunded (by resolution date). */
  async report(organizationId: string, from: Date, to: Date) {
    const [row] = await this.ds.query<Record<string, number>[]>(
      `SELECT
         COALESCE(SUM("amountCents") FILTER (WHERE "confirmedAt" >= $2 AND "confirmedAt" < $3), 0)::int AS "receivedCents",
         COUNT(*) FILTER (WHERE "confirmedAt" >= $2 AND "confirmedAt" < $3)::int AS "receivedCount",
         COALESCE(SUM("amountCents") FILTER (WHERE "status" = 'retido' AND "resolvedAt" >= $2 AND "resolvedAt" < $3), 0)::int AS "retainedCents",
         COUNT(*) FILTER (WHERE "status" = 'retido' AND "resolvedAt" >= $2 AND "resolvedAt" < $3)::int AS "retainedCount",
         COALESCE(SUM("amountCents") FILTER (WHERE "status" = 'devolvido' AND "resolvedAt" >= $2 AND "resolvedAt" < $3), 0)::int AS "refundedCents",
         COUNT(*) FILTER (WHERE "status" = 'devolvido' AND "resolvedAt" >= $2 AND "resolvedAt" < $3)::int AS "refundedCount"
       FROM "appointment_deposits" WHERE "organizationId" = $1`,
      [organizationId, from, to],
    );
    return row;
  }
}
