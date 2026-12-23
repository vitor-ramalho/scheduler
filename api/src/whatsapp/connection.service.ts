import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import type { WhatsappConfig } from '../config/whatsapp.config';
import { Organization } from '../organizations/entities/organization.entity';
import { ConnectWhatsappDto } from './dto/connect-whatsapp.dto';
import { EmbeddedSignupDto } from './dto/embedded-signup.dto';
import {
  TemplateState,
  WhatsappConnection,
} from './entities/whatsapp-connection.entity';
import { TEMPLATE_DEFS } from './templates';
import { decryptToken, encryptToken } from './token-crypto';
import { WhatsappApiClient, WhatsappApiError } from './whatsapp-api.client';

export interface ResolvedConnection {
  organizationId: string;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
}

@Injectable()
export class WhatsappConnectionService {
  private readonly logger = new Logger(WhatsappConnectionService.name);

  constructor(
    @InjectRepository(WhatsappConnection)
    private readonly repo: Repository<WhatsappConnection>,
    @InjectRepository(Organization)
    private readonly orgs: Repository<Organization>,
    private readonly api: WhatsappApiClient,
    private readonly config: ConfigService,
  ) {}

  // The app boots without the key; only a WhatsApp feature in use needs it.
  private key(): string {
    const key = this.config.get<WhatsappConfig>('whatsapp')?.tokenKey;
    if (!key) {
      throw new ServiceUnavailableException(
        'WhatsApp is not configured (WHATSAPP_TOKEN_KEY missing)',
      );
    }
    return key;
  }

  async connect(organizationId: string, dto: ConnectWhatsappDto) {
    const key = this.key();
    if (!(await this.orgs.exists({ where: { id: organizationId } }))) {
      throw new NotFoundException('Organization not found');
    }
    const conn =
      (await this.repo.findOne({ where: { organizationId } })) ??
      this.repo.create({ organizationId });
    Object.assign(conn, {
      phoneNumberId: dto.phoneNumberId,
      wabaId: dto.wabaId,
      displayPhone: dto.displayPhone,
      accessTokenEnc: encryptToken(dto.accessToken, key),
      status: 'active',
      templates: {},
    });
    await this.repo.save(conn);

    // Logged, not fatal: sending still works; only inbound messages depend on it.
    try {
      await this.api.subscribeApp(dto.wabaId, dto.accessToken);
    } catch (err) {
      this.logger.warn(
        `WABA subscribe failed for ${organizationId}: ${err instanceof Error ? err.message : err}`,
      );
    }

    // A template failure must not fail the connect: it is recorded as ERROR.
    const templates: Record<string, TemplateState> = {};
    for (const def of TEMPLATE_DEFS) {
      try {
        const r = await this.api.createTemplate(
          dto.wabaId,
          dto.accessToken,
          def,
        );
        templates[def.name] = { status: r.status, id: r.id };
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'unknown error';
        this.logger.warn(`Template ${def.name} failed for ${organizationId}`);
        templates[def.name] = { status: 'ERROR', reason };
      }
    }
    conn.templates = templates;
    conn.templatesCheckedAt = new Date();
    await this.repo.save(conn);
    // Reconnecting a WABA that already has the templates: Meta rejects the
    // duplicate create, so read their real status instead of showing ERROR.
    if (Object.values(templates).some((t) => t.status === 'ERROR')) {
      await this.refreshTemplates(organizationId);
      return this.toPublic(
        (await this.repo.findOne({ where: { organizationId } })) ?? conn,
      );
    }
    return this.toPublic(conn);
  }

  /** Clinic self-service: finishes Meta Embedded Signup and reuses connect(). */
  async connectEmbedded(organizationId: string, dto: EmbeddedSignupDto) {
    const key = this.key();
    const accessToken = await this.api.exchangeCode(dto.code);
    const { phoneNumberId, wabaId } = await this.resolveSignupIds(
      dto,
      accessToken,
    );
    const phone = await this.api.getPhone(phoneNumberId, accessToken);
    // Numbers kept on the WhatsApp Business app (coexistence) are already registered.
    if (!phone.is_on_biz_app) {
      try {
        await this.api.registerPhone(
          phoneNumberId,
          accessToken,
          registrationPin(key, phoneNumberId),
        );
      } catch (err) {
        // Already-registered numbers can fail here and still send fine.
        this.logger.warn(
          `Phone register failed for ${organizationId}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    return this.connect(organizationId, {
      phoneNumberId,
      wabaId,
      displayPhone: phone.display_phone_number ?? phoneNumberId,
      accessToken,
    });
  }

  // The popup's session message is not always delivered (seen with coexistence): fall back to what
  // the token was granted. Ambiguity is an error rather than a guess.
  private async resolveSignupIds(dto: EmbeddedSignupDto, accessToken: string) {
    if (dto.phoneNumberId && dto.wabaId) {
      return { phoneNumberId: dto.phoneNumberId, wabaId: dto.wabaId };
    }
    const wabaIds = dto.wabaId
      ? [dto.wabaId]
      : await this.api.grantedWabaIds(accessToken);
    const found = (
      await Promise.all(
        wabaIds.map(async (wabaId) =>
          (await this.api.wabaPhones(wabaId, accessToken)).map((p) => ({
            wabaId,
            phoneNumberId: p.id,
          })),
        ),
      )
    ).flat();
    if (found.length !== 1) {
      throw new WhatsappApiError(
        found.length
          ? 'Mais de um número foi autorizado; conecte de novo escolhendo só um.'
          : 'Nenhum número de WhatsApp foi autorizado no cadastro da Meta.',
      );
    }
    return found[0];
  }

  async disconnect(organizationId: string) {
    await this.repo.update({ organizationId }, { status: 'disconnected' });
  }

  async getPublic(organizationId: string) {
    const conn = await this.repo.findOne({ where: { organizationId } });
    return this.toPublic(conn);
  }

  private toPublic(conn: WhatsappConnection | null) {
    if (!conn || conn.status !== 'active') return { connected: false };
    return {
      connected: true,
      status: conn.status,
      displayPhone: conn.displayPhone,
      templates: conn.templates,
    };
  }

  resolveByPhoneNumberId(phoneNumberId: string) {
    return this.resolve({ phoneNumberId, status: 'active' });
  }

  resolveByOrganizationId(organizationId: string) {
    return this.resolve({ organizationId, status: 'active' });
  }

  private async resolve(
    where: FindOptionsWhere<WhatsappConnection>,
  ): Promise<ResolvedConnection | null> {
    const conn = await this.repo.findOne({ where });
    if (!conn) return null;
    return {
      organizationId: conn.organizationId,
      phoneNumberId: conn.phoneNumberId,
      wabaId: conn.wabaId,
      accessToken: decryptToken(conn.accessTokenEnc, this.key()),
    };
  }

  async isTemplateApproved(organizationId: string, name: string) {
    const conn = await this.repo.findOne({ where: { organizationId } });
    return (
      conn?.status === 'active' && conn.templates?.[name]?.status === 'APPROVED'
    );
  }

  // minAgeMs > 0 skips the Graph call when the last check is recent.
  async refreshTemplates(organizationId: string, minAgeMs = 0) {
    const conn = await this.repo.findOne({ where: { organizationId } });
    if (!conn || conn.status !== 'active') return;
    if (
      minAgeMs > 0 &&
      conn.templatesCheckedAt &&
      Date.now() - conn.templatesCheckedAt.getTime() < minAgeMs
    ) {
      return;
    }
    // Stamp first so a failing Graph is not retried on every request.
    conn.templatesCheckedAt = new Date();
    try {
      const found = await this.api.getTemplates(
        conn.wabaId,
        decryptToken(conn.accessTokenEnc, this.key()),
        TEMPLATE_DEFS.map((d) => d.name),
      );
      const templates = { ...conn.templates };
      for (const t of found) {
        templates[t.name] = {
          status: t.status,
          ...(t.id && { id: t.id }),
          ...(t.reason && { reason: t.reason }),
        };
      }
      // Templates added after this number connected (e.g. the deposit ones) get created now.
      const token = decryptToken(conn.accessTokenEnc, this.key());
      for (const def of TEMPLATE_DEFS) {
        if (found.some((t) => t.name === def.name)) continue;
        try {
          const r = await this.api.createTemplate(conn.wabaId, token, def);
          templates[def.name] = { status: r.status, id: r.id };
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'unknown error';
          templates[def.name] = { status: 'ERROR', reason };
        }
      }
      conn.templates = templates;
    } catch (err) {
      this.logger.warn(
        `Template refresh failed for ${organizationId}: ${err instanceof Error ? err.message : err}`,
      );
    }
    await this.repo.save(conn);
  }
}

/** 2-step verification PIN for a number we register: derived, so it is recoverable without storing it. */
export function registrationPin(key: string, phoneNumberId: string): string {
  const n = createHmac('sha256', key)
    .update(phoneNumberId)
    .digest()
    .readUInt32BE(0);
  return String(n % 1_000_000).padStart(6, '0');
}
