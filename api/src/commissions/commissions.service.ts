import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { clinicDateRange } from '../common/time/clinic-time';
import { Professional } from '../professional/entities/professional.entity';
import { Service } from '../services/entities/service.entity';
import { bpsToPercent, percentToBps } from './commission.logic';
import {
  CreateAdjustmentDto,
  CreateClosingDto,
  UpdateCommissionRuleDto,
  UpdateCommissionSettingsDto,
} from './dto/commission.dto';
import { CommissionClosing } from './entities/commission-closing.entity';
import {
  CommissionEntry,
  CommissionEntryKind,
} from './entities/commission-entry.entity';
import { CommissionRule } from './entities/commission-rule.entity';
import { CommissionServiceRate } from './entities/commission-service-rate.entity';
import { CommissionSettings } from './entities/commission-settings.entity';

interface EntryRow {
  id: string;
  professionalId: string;
  appointmentId: string | null;
  serviceName: string | null;
  kind: CommissionEntryKind;
  baseCents: number;
  bps: number;
  amountCents: number;
  occurredAt: Date;
  reason: string | null;
  reversalOfId: string | null;
  reversedAt: Date | null;
  closingId: string | null;
  createdAt: Date;
  clientName: string | null;
  createdByName: string | null;
}

type ClosingRow = Omit<CommissionClosing, 'organizationId'> & {
  professionalName: string;
  paidByName: string | null;
};

// Client name is read through the appointment (never copied into the ledger).
const ENTRY_SELECT = `
  SELECT e."id", e."professionalId", e."appointmentId", e."serviceName", e."kind", e."baseCents", e."bps",
         e."amountCents", e."occurredAt", e."reason", e."reversalOfId", e."reversedAt", e."closingId", e."createdAt",
         c."name" AS "clientName", NULLIF(TRIM(CONCAT(u."firstName", ' ', u."lastName")), '') AS "createdByName"
  FROM "commission_entries" e
  LEFT JOIN "appointments" a ON a."id" = e."appointmentId"
  LEFT JOIN "clients" c ON c."id" = a."clientId"
  LEFT JOIN "users" u ON u."id" = e."createdByUserId"`;

// Dates as text: node-pg would turn a DATE into a local-midnight Date and shift it across time zones.
const CLOSING_SELECT = `
  SELECT cl."id", cl."professionalId", to_char(cl."periodFrom", 'YYYY-MM-DD') AS "periodFrom",
         to_char(cl."periodTo", 'YYYY-MM-DD') AS "periodTo", cl."totalCents",
         to_char(cl."paidAt", 'YYYY-MM-DD') AS "paidAt", cl."paymentMethod", cl."note", cl."paidByUserId", cl."createdAt",
         p."name" AS "professionalName",
         NULLIF(TRIM(CONCAT(u."firstName", ' ', u."lastName")), '') AS "paidByName"
  FROM "commission_closings" cl
  JOIN "professionals" p ON p."id" = cl."professionalId"
  LEFT JOIN "users" u ON u."id" = cl."paidByUserId"`;

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

@Injectable()
export class CommissionsService {
  constructor(private readonly dataSource: DataSource) {}

  private get m() {
    return this.dataSource.manager;
  }

  // ---- settings -------------------------------------------------------------------------------------------

  async getSettings(organizationId: string) {
    const s = await this.m.findOne(CommissionSettings, {
      where: { organizationId },
    });
    return {
      enabled: s?.enabled ?? false,
      includeRetainedDeposit: s?.includeRetainedDeposit ?? false,
    };
  }

  /** Partial update; turning the switch off never deletes entries, turning it on never backfills. */
  async updateSettings(
    organizationId: string,
    dto: UpdateCommissionSettingsDto,
  ) {
    const current = await this.getSettings(organizationId);
    await this.m.upsert(
      CommissionSettings,
      {
        organizationId,
        enabled: dto.enabled ?? current.enabled,
        includeRetainedDeposit:
          dto.includeRetainedDeposit ?? current.includeRetainedDeposit,
      },
      ['organizationId'],
    );
    return this.getSettings(organizationId);
  }

  /** Commission routes refuse while the org's "Usar comissão" switch is off. */
  async assertEnabled(organizationId: string) {
    if (!(await this.getSettings(organizationId)).enabled) {
      throw new ConflictException({
        statusCode: 409,
        code: 'COMMISSION_DISABLED',
        message:
          'A comissão está desligada nesta empresa. Ligue "Usar comissão" em Desempenho para usar regras, fechamento e histórico.',
      });
    }
  }

  // ---- rules ----------------------------------------------------------------------------------------------

  async listRules(organizationId: string) {
    await this.assertEnabled(organizationId);
    const [professionals, rules, rates] = await Promise.all([
      this.m.find(Professional, {
        where: { organization: { id: organizationId } },
        order: { name: 'ASC' },
      }),
      this.m.find(CommissionRule, { where: { organizationId } }),
      this.m.find(CommissionServiceRate, { where: { organizationId } }),
    ]);
    const ruleBy = new Map(rules.map((r) => [r.professionalId, r]));
    return professionals.map((p) => {
      const r = ruleBy.get(p.id);
      return {
        professionalId: p.id,
        professionalName: p.name,
        enabled: r?.enabled ?? false,
        defaultPercent: bpsToPercent(r?.defaultBps ?? 0),
        overrides: rates
          .filter((x) => x.professionalId === p.id)
          .map((x) => ({
            serviceId: x.serviceId,
            percent: bpsToPercent(x.bps),
          })),
      };
    });
  }

  async updateRule(
    organizationId: string,
    professionalId: string,
    dto: UpdateCommissionRuleDto,
  ) {
    await this.assertEnabled(organizationId);
    await this.dataSource.transaction(async (m) => {
      await this.assertProfessional(m, organizationId, professionalId);
      const serviceIds = dto.overrides.map((o) => o.serviceId);
      if (serviceIds.length) {
        const found = await m.count(Service, {
          where: { id: In(serviceIds), organization: { id: organizationId } },
        });
        if (found !== serviceIds.length)
          throw new NotFoundException('Service not found');
      }
      await m.upsert(
        CommissionRule,
        {
          organizationId,
          professionalId,
          enabled: dto.enabled,
          defaultBps: percentToBps(dto.defaultPercent),
        },
        ['professionalId'],
      );
      await m.delete(CommissionServiceRate, { organizationId, professionalId });
      if (dto.overrides.length) {
        await m.insert(
          CommissionServiceRate,
          dto.overrides.map((o) => ({
            organizationId,
            professionalId,
            serviceId: o.serviceId,
            bps: percentToBps(o.percent),
          })),
        );
      }
    });
    const rules = await this.listRules(organizationId);
    return rules.find((r) => r.professionalId === professionalId);
  }

  // ---- statement ------------------------------------------------------------------------------------------

  /**
   * Per professional for [from, to]: unpaid entries dated before the end (earlier ones flagged `late`) plus
   * entries of the period already locked by a paid closing.
   */
  async statement(organizationId: string, from: string, to: string) {
    await this.assertEnabled(organizationId);
    const [start, end] = clinicDateRange(from, to);
    const [professionals, rules, rows] = await Promise.all([
      this.m.find(Professional, {
        where: { organization: { id: organizationId } },
        order: { name: 'ASC' },
      }),
      this.m.find(CommissionRule, { where: { organizationId } }),
      this.m.query<EntryRow[]>(
        `${ENTRY_SELECT}
         WHERE e."organizationId" = $1 AND e."occurredAt" < $3
           AND (e."closingId" IS NULL OR e."occurredAt" >= $2)
         ORDER BY e."occurredAt", e."createdAt"`,
        [organizationId, start, end],
      ),
    ]);
    const enabled = new Set(
      rules.filter((r) => r.enabled).map((r) => r.professionalId),
    );
    return {
      from,
      to,
      professionals: professionals
        .map((p) => {
          const entries = rows
            .filter((r) => r.professionalId === p.id)
            .map((r) => this.toEntry(r, start));
          return {
            professionalId: p.id,
            professionalName: p.name,
            enabled: enabled.has(p.id),
            ...this.totals(entries),
            entries,
          };
        })
        .filter((p) => p.enabled || p.entries.length > 0),
    };
  }

  private toEntry(r: EntryRow, periodStart?: Date) {
    const status = r.closingId ? ('pago' as const) : ('aberto' as const);
    return {
      id: r.id,
      appointmentId: r.appointmentId,
      kind: r.kind,
      serviceName: r.serviceName,
      clientName: r.clientName,
      baseCents: r.baseCents,
      percent: bpsToPercent(r.bps),
      amountCents: r.amountCents,
      occurredAt: r.occurredAt,
      reason: r.reason,
      reversalOfId: r.reversalOfId,
      reversed: r.reversedAt !== null,
      closingId: r.closingId,
      createdAt: r.createdAt,
      createdByName: r.createdByName,
      status,
      late:
        status === 'aberto' &&
        !!periodStart &&
        new Date(r.occurredAt) < periodStart,
      noPrice: r.kind === 'servico' && r.baseCents === 0,
    };
  }

  private totals(entries: ReturnType<CommissionsService['toEntry']>[]) {
    const of = (...kinds: CommissionEntryKind[]) =>
      entries.filter((e) => kinds.includes(e.kind));
    return {
      appointments: of('servico').length - of('estorno').length,
      baseCents: sum(of('servico', 'estorno').map((e) => e.baseCents)),
      commissionCents: sum(
        of('servico', 'estorno', 'sinal_retido').map((e) => e.amountCents),
      ),
      adjustmentsCents: sum(of('ajuste').map((e) => e.amountCents)),
      openCents: sum(
        entries.filter((e) => e.status === 'aberto').map((e) => e.amountCents),
      ),
      paidCents: sum(
        entries.filter((e) => e.status === 'pago').map((e) => e.amountCents),
      ),
      openCount: entries.filter((e) => e.status === 'aberto').length,
    };
  }

  // ---- adjustments ----------------------------------------------------------------------------------------

  async createAdjustment(
    organizationId: string,
    actorUserId: string,
    dto: CreateAdjustmentDto,
  ) {
    await this.assertEnabled(organizationId);
    await this.assertProfessional(this.m, organizationId, dto.professionalId);
    const saved = await this.m.save(
      this.m.create(CommissionEntry, {
        organizationId,
        professionalId: dto.professionalId,
        appointmentId: null,
        serviceId: null,
        serviceName: null,
        kind: 'ajuste',
        baseCents: 0,
        bps: 0,
        amountCents: dto.amountCents,
        occurredAt: dto.date
          ? clinicDateRange(dto.date, dto.date)[0]
          : new Date(),
        reason: dto.reason,
        createdByUserId: actorUserId,
      }),
    );
    return { id: saved.id };
  }

  // ---- closings -------------------------------------------------------------------------------------------

  /** Marks paid: one closing locking every unpaid entry of the professional dated before the period end. */
  async createClosing(
    organizationId: string,
    actorUserId: string,
    dto: CreateClosingDto,
  ) {
    await this.assertEnabled(organizationId);
    if (dto.from > dto.to)
      throw new BadRequestException('from must not be after to');
    const [, end] = clinicDateRange(dto.from, dto.to);
    return this.dataSource.transaction(async (m) => {
      await this.assertProfessional(m, organizationId, dto.professionalId);
      const closing = await m.save(
        m.create(CommissionClosing, {
          organizationId,
          professionalId: dto.professionalId,
          periodFrom: dto.from,
          periodTo: dto.to,
          totalCents: 0,
          paidAt: dto.paidAt,
          paymentMethod: dto.paymentMethod,
          note: dto.note ?? null,
          paidByUserId: actorUserId,
        }),
      );
      // Row locks make a concurrent closing for the same professional wait and then match nothing.
      const [locked] = await m.query<[{ amountCents: number }[], number]>(
        `UPDATE "commission_entries" SET "closingId" = $1
         WHERE "organizationId" = $2 AND "professionalId" = $3 AND "closingId" IS NULL AND "occurredAt" < $4
         RETURNING "amountCents"`,
        [closing.id, organizationId, dto.professionalId, end],
      );
      if (locked.length === 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'NOTHING_TO_CLOSE',
          message:
            'No unpaid commission entries for this professional and period',
        });
      }
      closing.totalCents = sum(locked.map((r) => r.amountCents));
      await m.update(CommissionClosing, closing.id, {
        totalCents: closing.totalCents,
      });
      return { ...closing, entryCount: locked.length };
    });
  }

  async listClosings(organizationId: string, professionalId?: string) {
    await this.assertEnabled(organizationId);
    return this.m.query<ClosingRow[]>(
      `${CLOSING_SELECT}
       WHERE cl."organizationId" = $1 AND ($2::uuid IS NULL OR cl."professionalId" = $2)
       ORDER BY cl."createdAt" DESC
       LIMIT 200`,
      [organizationId, professionalId ?? null],
    );
  }

  async getClosing(organizationId: string, id: string) {
    await this.assertEnabled(organizationId);
    const [closing] = await this.m.query<ClosingRow[]>(
      `${CLOSING_SELECT}
       WHERE cl."organizationId" = $1 AND cl."id" = $2`,
      [organizationId, id],
    );
    if (!closing) throw new NotFoundException('Closing not found');
    const rows = await this.m.query<EntryRow[]>(
      `${ENTRY_SELECT} WHERE e."organizationId" = $1 AND e."closingId" = $2 ORDER BY e."occurredAt", e."createdAt"`,
      [organizationId, id],
    );
    const entries = rows.map((r) => this.toEntry(r));
    return { ...closing, ...this.totals(entries), entries };
  }

  private async assertProfessional(
    m: EntityManager,
    organizationId: string,
    id: string,
  ) {
    const ok = await m.exists(Professional, {
      where: { id, organization: { id: organizationId } },
    });
    if (!ok) throw new NotFoundException('Professional not found');
  }
}
