import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { WhatsappConfig } from '../config/whatsapp.config';
import { postToCaixa } from './caixa-client';
import {
  LoyaltyDelivery,
  LoyaltyEventType,
  LoyaltyPayload,
} from './entities/loyalty-delivery.entity';
import { OrganizationIntegration } from './entities/organization-integration.entity';
import {
  buildCreditPayload,
  buildReversalPayload,
  describeFailure,
  nextCycle,
  toE164BR,
} from './loyalty-delivery.logic';
import { nextDelayMs } from './os-delivery.logic';

const BATCH = 10;
const LEASE_MS = 120_000; // claim window so concurrent runners skip a row being sent
const DISABLED_RETRY_MS = 3_600_000;
const PATH = '/integrations/inbound/loyalty-events';

@Injectable()
export class LoyaltyOutboxService {
  private readonly logger = new Logger(LoyaltyOutboxService.name);

  constructor(
    @InjectRepository(LoyaltyDelivery)
    private readonly deliveries: Repository<LoyaltyDelivery>,
    @InjectRepository(OrganizationIntegration)
    private readonly integrations: Repository<OrganizationIntegration>,
    private readonly config: ConfigService,
  ) {}

  // Never throws: loyalty must never block or fail the status change.
  async enqueue(appointment: Appointment, type: LoyaltyEventType) {
    try {
      const organizationId = appointment.organization.id;
      const rows = await this.deliveries.find({
        where: { appointmentId: appointment.id },
        order: { cycle: 'DESC' },
        take: 2,
      });
      const cycle = nextCycle(rows, type);
      if (cycle === null) return;
      let payload: LoyaltyPayload;
      if (type === 'credit') {
        // Only credits honour the toggle: a reversal of a sent credit is always queued (parked while off).
        const integration = await this.integrations.findOne({
          where: { organizationId },
        });
        if (!integration?.loyaltyEnabled) return;
        const phone = toE164BR(appointment.client?.phone);
        if (!phone) {
          const tail = (appointment.client?.phone ?? '')
            .replace(/\D/g, '')
            .slice(-4);
          this.logger.warn(
            `Loyalty credit skipped for ${appointment.id}: phone …${tail} is not a BR number`,
          );
          return;
        }
        payload = buildCreditPayload(appointment, cycle, phone);
      } else {
        const credit = rows.find(
          (r) => r.cycle === cycle && r.type === 'credit',
        );
        if (!credit) return;
        payload = buildReversalPayload(credit.payload);
      }
      await this.deliveries
        .createQueryBuilder()
        .insert()
        .values({
          organizationId,
          appointmentId: appointment.id,
          cycle,
          type,
          payload,
        })
        .orIgnore() // UNIQUE(appointmentId, cycle, type): concurrent changes never duplicate
        .execute();
    } catch (err) {
      this.logger.error(
        `Could not enqueue loyalty ${type} for ${appointment.id}: ${String(err)}`,
      );
    }
  }

  // Turning the toggle on releases parked rows now instead of after the 1h park.
  async releaseParked(organizationId: string) {
    await this.deliveries.update(
      { organizationId, status: 'pending' },
      { nextAttemptAt: () => 'now()' }, // DB clock: claimDue compares against now()
    );
  }

  // A reversal waits while its credit is still pending, else the Caixa answers NOT_CREDITED and then credits.
  private async claimDue(): Promise<LoyaltyDelivery[]> {
    const rows: unknown = await this.deliveries.query(
      `UPDATE "loyalty_deliveries" SET "nextAttemptAt" = $1
       WHERE "id" IN (
         SELECT d."id" FROM "loyalty_deliveries" d
         WHERE d."status" = 'pending' AND d."nextAttemptAt" <= now()
           AND NOT (d."type" = 'reversal' AND EXISTS (
             SELECT 1 FROM "loyalty_deliveries" c
             WHERE c."appointmentId" = d."appointmentId" AND c."cycle" = d."cycle"
               AND c."type" = 'credit' AND c."status" = 'pending'))
         ORDER BY d."nextAttemptAt" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
       RETURNING *`,
      [new Date(Date.now() + LEASE_MS)],
    );
    // pg UPDATE...RETURNING gives [rows, count]
    return (
      Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows
    ) as LoyaltyDelivery[];
  }

  async deliverDue(): Promise<number> {
    const due = await this.claimDue();
    for (const row of due) {
      try {
        await this.deliverOne(row);
      } catch (err) {
        this.logger.error(`Loyalty delivery ${row.id} crashed: ${String(err)}`);
      }
    }
    return due.length;
  }

  private async deliverOne(row: LoyaltyDelivery) {
    const integration = await this.integrations.findOne({
      where: { organizationId: row.organizationId },
    });
    if (!integration?.loyaltyEnabled) {
      // Paused or removed: keep it for later without burning an attempt.
      await this.deliveries.update(row.id, {
        nextAttemptAt: new Date(Date.now() + DISABLED_RETRY_MS),
        lastError: 'Fidelidade desligada ou integração não configurada',
      });
      return;
    }
    const tokenKey = this.config.get<WhatsappConfig>('whatsapp')?.tokenKey;
    const res = await postToCaixa(
      integration,
      tokenKey ?? '',
      PATH,
      row.payload,
    );
    const attempts = row.attempts + 1;
    if (res.kind === 'delivered') {
      // credited | reversed | duplicate | ignored all count as delivered.
      const data = (res.data ?? {}) as { status?: unknown; reason?: unknown };
      await this.deliveries.update(row.id, {
        status: 'delivered',
        attempts,
        lastError: null,
        result: {
          ...(typeof data.status === 'string' && { status: data.status }),
          ...(typeof data.reason === 'string' && { reason: data.reason }),
        },
      });
      return;
    }
    const delay = res.kind === 'retry' ? nextDelayMs(attempts) : null;
    await this.deliveries.update(row.id, {
      attempts,
      lastError: describeFailure(res.error, res.data),
      ...(delay === null
        ? { status: 'failed' as const }
        : { nextAttemptAt: new Date(Date.now() + delay) }),
    });
  }
}
