import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import axios from 'axios';
import { Repository } from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { WhatsappConfig } from '../config/whatsapp.config';
import { decryptToken } from '../whatsapp/token-crypto';
import { OrganizationIntegration } from './entities/organization-integration.entity';
import { OsDelivery } from './entities/os-delivery.entity';
import {
  buildPayload,
  classifyStatus,
  nextDelayMs,
  signRequest,
} from './os-delivery.logic';
import { BLOCKED_ERROR, guardedAgents, validateTarget } from './ssrf-guard';

const BATCH = 10;
const LEASE_MS = 120_000; // claim window so concurrent runners skip a row being sent
const TIMEOUT_MS = 10_000;
const DISABLED_RETRY_MS = 3_600_000;

@Injectable()
export class OsOutboxService {
  private readonly logger = new Logger(OsOutboxService.name);

  constructor(
    @InjectRepository(OsDelivery)
    private readonly deliveries: Repository<OsDelivery>,
    @InjectRepository(OrganizationIntegration)
    private readonly integrations: Repository<OrganizationIntegration>,
    private readonly config: ConfigService,
  ) {}

  // Never throws: a failure here must not break the status change.
  async enqueueOnRealizado(appointment: Appointment): Promise<void> {
    try {
      const orgId = appointment.organization.id;
      const integration = await this.integrations.findOne({
        where: { organizationId: orgId },
      });
      if (!integration?.enabled) return;
      await this.deliveries
        .createQueryBuilder()
        .insert()
        .values({
          organizationId: orgId,
          appointmentId: appointment.id,
          payload: buildPayload(appointment),
        })
        .orIgnore() // UNIQUE(appointmentId): re-marking realizado never duplicates
        .execute();
    } catch (err) {
      this.logger.error(
        `Could not enqueue OS delivery for ${appointment.id}: ${String(err)}`,
      );
    }
  }

  private async claimDue(): Promise<OsDelivery[]> {
    const rows: unknown = await this.deliveries.query(
      `UPDATE "os_deliveries" SET "nextAttemptAt" = $1
       WHERE "id" IN (
         SELECT "id" FROM "os_deliveries"
         WHERE "status" = 'pending' AND "nextAttemptAt" <= now()
         ORDER BY "nextAttemptAt" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
       RETURNING *`,
      [new Date(Date.now() + LEASE_MS)],
    );
    // pg UPDATE...RETURNING gives [rows, count]
    return (
      Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows
    ) as OsDelivery[];
  }

  async deliverDue(): Promise<number> {
    const due = await this.claimDue();
    for (const row of due) {
      try {
        await this.deliverOne(row);
      } catch (err) {
        this.logger.error(`OS delivery ${row.id} crashed: ${String(err)}`);
      }
    }
    return due.length;
  }

  private async deliverOne(row: OsDelivery) {
    const integration = await this.integrations.findOne({
      where: { organizationId: row.organizationId },
    });
    if (!integration?.enabled) {
      // Paused or removed: keep it for later without burning an attempt.
      await this.deliveries.update(row.id, {
        nextAttemptAt: new Date(Date.now() + DISABLED_RETRY_MS),
        lastError: 'Integration disabled or not configured',
      });
      return;
    }
    const outcome = await this.send(integration, row);
    const attempts = row.attempts + 1;
    if (outcome.kind === 'delivered') {
      await this.deliveries.update(row.id, {
        status: 'delivered',
        attempts,
        osNumber: outcome.osNumber,
        lastError: null,
      });
      return;
    }
    const delay = outcome.kind === 'retry' ? nextDelayMs(attempts) : null;
    await this.deliveries.update(row.id, {
      attempts,
      lastError: outcome.error.slice(0, 500),
      ...(delay === null
        ? { status: 'failed' as const }
        : { nextAttemptAt: new Date(Date.now() + delay) }),
    });
  }

  private async send(integration: OrganizationIntegration, row: OsDelivery) {
    const tokenKey = this.config.get<WhatsappConfig>('whatsapp')?.tokenKey;
    let key: string;
    try {
      key = decryptToken(integration.keyEncrypted, tokenKey ?? '');
    } catch {
      return {
        kind: 'permanent' as const,
        error: 'Stored key cannot be decrypted',
      };
    }
    const body = JSON.stringify(row.payload);
    const ts = Math.floor(Date.now() / 1000);
    try {
      // Re-check at send time: config may predate the guard or the allowlist.
      if (await validateTarget(integration.caixaBaseUrl)) {
        return { kind: 'permanent' as const, error: BLOCKED_ERROR };
      }
      const res = await axios.post<{ number?: string; message?: unknown }>(
        `${integration.caixaBaseUrl}/integrations/inbound/service-orders`,
        body,
        {
          timeout: TIMEOUT_MS,
          maxRedirects: 0,
          ...guardedAgents(),
          validateStatus: () => true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
            'X-Softv-Timestamp': String(ts),
            'X-Softv-Signature': signRequest(key, ts, body),
          },
        },
      );
      const kind = classifyStatus(res.status);
      if (kind === 'delivered') {
        return { kind, osNumber: res.data?.number ?? null };
      }
      return { kind, error: `HTTP ${res.status}` };
    } catch (err) {
      // Generic classes only: raw messages would leak internal host:port info.
      const e = err as { code?: string; message?: string };
      const error =
        e.message === BLOCKED_ERROR
          ? BLOCKED_ERROR
          : e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT'
            ? 'Timeout'
            : 'Falha de rede';
      return {
        kind:
          error === BLOCKED_ERROR ? ('permanent' as const) : ('retry' as const),
        error,
      };
    }
  }
}
