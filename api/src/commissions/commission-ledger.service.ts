import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { commissionCents, priceToCents, resolveBps } from './commission.logic';
import {
  CommissionEntry,
  CommissionEntryKind,
} from './entities/commission-entry.entity';
import { CommissionRule } from './entities/commission-rule.entity';
import { CommissionServiceRate } from './entities/commission-service-rate.entity';
import { CommissionSettings } from './entities/commission-settings.entity';

// Professional and service come from the appointment itself (org-scoped), never from the caller.
export interface DepositRetainedInput {
  organizationId: string;
  appointmentId: string;
  amountCents: number;
  actorUserId?: string | null;
}

interface AppointmentRow {
  status: string;
  professionalId: string;
  serviceId: string | null;
  startDate: Date;
  serviceName: string | null;
  price: string | null;
}

@Injectable()
export class CommissionLedgerService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Brings the ledger in line with the appointment's committed state: a live `servico` entry exists iff the
   * appointment is `realizado`, for its current professional. State-based (not transition-based) and run
   * under a row lock on the appointment, so repeats and races converge on the last committed status.
   */
  async reconcile(
    organizationId: string,
    appointmentId: string,
    actorUserId?: string | null,
  ): Promise<void> {
    if (!(await this.isEnabled(organizationId))) return;
    await this.dataSource.transaction(async (m) => {
      const [a] = await m.query<AppointmentRow[]>(
        `SELECT a."status", a."professionalId", a."serviceId", a."startDate", s."name" AS "serviceName", s."price"
         FROM "appointments" a LEFT JOIN "services" s ON s."id" = a."serviceId"
         WHERE a."id" = $1 AND a."organizationId" = $2
         FOR UPDATE OF a`,
        [appointmentId, organizationId],
      );
      if (!a) return;

      const live = await m.findOne(CommissionEntry, {
        where: {
          organizationId,
          appointmentId,
          kind: 'servico',
          reversedAt: IsNull(),
        },
        lock: { mode: 'pessimistic_write' },
      });
      const wanted = a.status === 'realizado';
      if (live && (!wanted || live.professionalId !== a.professionalId)) {
        await this.reverse(m, live, actorUserId ?? null);
      } else if (live) {
        return;
      }
      if (!wanted) return;
      await this.insertEntry(m, {
        organizationId,
        professionalId: a.professionalId,
        appointmentId,
        serviceId: a.serviceId,
        serviceName: a.serviceName,
        kind: 'servico',
        baseCents: priceToCents(a.price === null ? null : Number(a.price)),
        occurredAt: a.startDate,
        createdByUserId: actorUserId ?? null,
      });
    });
  }

  /**
   * Hook for the PIX deposit branch: call when a deposit becomes `retido` (no-show). No-op unless the org
   * enabled "sinal retido entra na comissão"; otherwise one `sinal_retido` entry with base = deposit and the
   * same percent rules as a service. Idempotent per appointment. Nothing calls it on this branch.
   */
  async onDepositRetained(
    input: DepositRetainedInput,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<void> {
    const settings = await manager.findOne(CommissionSettings, {
      where: { organizationId: input.organizationId },
    });
    if (!settings?.enabled || !settings.includeRetainedDeposit) return;
    const [a] = await manager.query<AppointmentRow[]>(
      `SELECT a."professionalId", a."serviceId", s."name" AS "serviceName"
       FROM "appointments" a LEFT JOIN "services" s ON s."id" = a."serviceId"
       WHERE a."id" = $1 AND a."organizationId" = $2`,
      [input.appointmentId, input.organizationId],
    );
    if (!a) return;
    await this.insertEntry(manager, {
      organizationId: input.organizationId,
      professionalId: a.professionalId,
      appointmentId: input.appointmentId,
      serviceId: a.serviceId,
      serviceName: a.serviceName,
      kind: 'sinal_retido',
      baseCents: input.amountCents,
      occurredAt: new Date(),
      createdByUserId: input.actorUserId ?? null,
    });
  }

  /** A retained deposit was switched back to refunded: reverse its live `sinal_retido` entry (idempotent). */
  async onDepositRefunded(
    input: Pick<
      DepositRetainedInput,
      'organizationId' | 'appointmentId' | 'actorUserId'
    >,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<void> {
    if (!(await this.isEnabled(input.organizationId, manager))) return;
    const live = await manager.findOne(CommissionEntry, {
      where: {
        organizationId: input.organizationId,
        appointmentId: input.appointmentId,
        kind: 'sinal_retido',
        reversedAt: IsNull(),
      },
      lock: { mode: 'pessimistic_write' },
    });
    if (live) await this.reverse(manager, live, input.actorUserId ?? null);
  }

  // "Usar comissão" off: the ledger is frozen (no new entries, no reversals); history stays as it was.
  private async isEnabled(
    organizationId: string,
    m: EntityManager = this.dataSource.manager,
  ) {
    const s = await m.findOne(CommissionSettings, {
      where: { organizationId },
    });
    return s?.enabled ?? false;
  }

  // Snapshot of rule + price at this moment; no entry when the professional's commission is off.
  private async insertEntry(
    m: EntityManager,
    e: Pick<
      CommissionEntry,
      | 'organizationId'
      | 'professionalId'
      | 'appointmentId'
      | 'serviceId'
      | 'serviceName'
      | 'baseCents'
      | 'occurredAt'
      | 'createdByUserId'
    > & { kind: CommissionEntryKind },
  ) {
    const rule = await m.findOne(CommissionRule, {
      where: {
        organizationId: e.organizationId,
        professionalId: e.professionalId,
      },
    });
    const rate = e.serviceId
      ? await m.findOne(CommissionServiceRate, {
          where: {
            organizationId: e.organizationId,
            professionalId: e.professionalId,
            serviceId: e.serviceId,
          },
        })
      : null;
    const bps = resolveBps(
      rule,
      new Map(rate ? [[rate.serviceId, rate.bps]] : []),
      e.serviceId,
    );
    if (bps === null) return;
    await m
      .createQueryBuilder()
      .insert()
      .into(CommissionEntry)
      .values({ ...e, bps, amountCents: commissionCents(e.baseCents, bps) })
      .orIgnore() // UQ_commission_entries_live: a concurrent insert for the same appointment wins
      .execute();
  }

  private async reverse(
    m: EntityManager,
    original: CommissionEntry,
    actor: string | null,
  ) {
    await m.insert(CommissionEntry, {
      organizationId: original.organizationId,
      professionalId: original.professionalId,
      appointmentId: original.appointmentId,
      serviceId: original.serviceId,
      serviceName: original.serviceName,
      kind: 'estorno',
      baseCents: -original.baseCents,
      bps: original.bps,
      amountCents: -original.amountCents,
      // Unpaid original: same date, so both cancel out in one closing. Paid: lands in the next closing.
      occurredAt: original.closingId ? new Date() : original.occurredAt,
      reversalOfId: original.id,
      createdByUserId: actor,
    });
    await m.update(CommissionEntry, original.id, { reversedAt: new Date() });
  }
}
