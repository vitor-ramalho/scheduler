import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WhatsappConfig } from '../config/whatsapp.config';
import { encryptToken } from '../whatsapp/token-crypto';
import { UpdateCaixaIntegrationDto } from './dto/caixa-integration.dto';
import { OrganizationIntegration } from './entities/organization-integration.entity';
import { OsDelivery } from './entities/os-delivery.entity';

export function maskKey(key: string): string {
  return `${key.slice(0, 11)}…`;
}

@Injectable()
export class IntegrationsService {
  constructor(
    @InjectRepository(OrganizationIntegration)
    private readonly repo: Repository<OrganizationIntegration>,
    @InjectRepository(OsDelivery)
    private readonly deliveries: Repository<OsDelivery>,
    private readonly config: ConfigService,
  ) {}

  // Never exposes the key: only the masked hint and a configured flag.
  async get(organizationId: string) {
    const row = await this.repo.findOne({ where: { organizationId } });
    return row
      ? {
          configured: true,
          caixaBaseUrl: row.caixaBaseUrl,
          keyHint: row.keyHint,
          enabled: row.enabled,
        }
      : { configured: false, caixaBaseUrl: '', keyHint: '', enabled: false };
  }

  async update(organizationId: string, dto: UpdateCaixaIntegrationDto) {
    const existing = await this.repo.findOne({ where: { organizationId } });
    const caixaBaseUrl = dto.caixaBaseUrl ?? existing?.caixaBaseUrl;
    if (!caixaBaseUrl || (!existing && !dto.key)) {
      throw new BadRequestException('caixaBaseUrl and key are required');
    }
    if (
      process.env.NODE_ENV === 'production' &&
      !caixaBaseUrl.startsWith('https://')
    ) {
      throw new BadRequestException('caixaBaseUrl must use https');
    }
    const row = existing ?? this.repo.create({ organizationId });
    row.caixaBaseUrl = caixaBaseUrl;
    row.enabled = dto.enabled ?? existing?.enabled ?? true;
    if (dto.key) {
      const tokenKey = this.config.get<WhatsappConfig>('whatsapp')?.tokenKey;
      if (!tokenKey) {
        throw new ServiceUnavailableException(
          'Integration is not available (WHATSAPP_TOKEN_KEY missing)',
        );
      }
      row.keyEncrypted = encryptToken(dto.key, tokenKey);
      row.keyHint = maskKey(dto.key);
    }
    await this.repo.save(row);
    return this.get(organizationId);
  }

  // The Caixa exposes no ping endpoint, so this only validates the stored config
  // (a real delivery is the only true end-to-end check).
  async test(organizationId: string) {
    const row = await this.repo.findOne({ where: { organizationId } });
    return { ok: !!row, enabled: !!row?.enabled };
  }

  recentDeliveries(organizationId: string) {
    return this.deliveries.find({
      where: { organizationId },
      order: { createdAt: 'DESC' },
      take: 20,
      select: [
        'id',
        'appointmentId',
        'status',
        'attempts',
        'nextAttemptAt',
        'lastError',
        'osNumber',
        'createdAt',
      ],
    });
  }
}
