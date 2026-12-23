import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from './entities/client.entity';
import { normalizePhoneBR } from '../whatsapp/phone';
import { ClientDto, UpdateClientDto } from './dto/client.dto';
import { audit, user } from '../common/audit/audit';

/** An empty CPF field means "no CPF": store null, never '' (the column is unique). */
const withNullableIdentifier = <T extends { identifier?: string | null }>(
  data: T,
): T => (data.identifier === '' ? { ...data, identifier: null } : data);

@Injectable()
export class ClientsService {
  constructor(
    @InjectRepository(Client)
    private readonly clientRepository: Repository<Client>,
  ) {}

  // Consent audit fields are only ever written here, never from the DTO.
  private applyConsent(
    client: Partial<Client>,
    consent: boolean | undefined,
    userId?: string,
  ) {
    // Re-consent after SAIR: fresh audit, opt-out cleared.
    const reConsent = consent === true && !!client.whatsappOptOutAt;
    if (reConsent) client.whatsappOptOutAt = null;
    if (consent === true && (reConsent || !client.whatsappConsentAt)) {
      client.whatsappConsentAt = new Date();
      client.whatsappConsentByUserId = userId ?? null;
      client.whatsappConsentSource = 'recepcao';
    } else if (consent === false) {
      client.whatsappConsentAt = null;
      client.whatsappConsentByUserId = null;
      client.whatsappConsentSource = null;
    }
  }

  // Same-org duplicate check so the 409 can say who already has the phone/email.
  // The DB unique indexes stay as the race backstop (DatabaseExceptionFilter).
  private async assertNotDuplicate(
    organizationId: string,
    data: { phone?: string; email?: string | null },
    excludeId?: string,
  ) {
    const base = () => {
      const qb = this.clientRepository
        .createQueryBuilder('c')
        .select(['c.id', 'c.name'])
        .where('c."organizationId" = :organizationId', { organizationId });
      return excludeId ? qb.andWhere('c.id != :excludeId', { excludeId }) : qb;
    };
    const phones = data.phone ? normalizePhoneBR(data.phone) : [];
    const byPhone = phones.length
      ? await base()
          .andWhere(`regexp_replace(c.phone, '\\D', '', 'g') IN (:...phones)`, {
            phones,
          })
          .getOne()
      : null;
    const byEmail = data.email
      ? await base()
          .andWhere('LOWER(c.email) = :email', {
            email: data.email.toLowerCase(),
          })
          .getOne()
      : null;
    const hit = byPhone ?? byEmail;
    if (hit) {
      const field = byPhone ? 'phone' : 'email';
      throw new ConflictException({
        statusCode: 409,
        code: 'CLIENT_DUPLICATE',
        field,
        message: `J� existe um cliente com este ${field === 'phone' ? 'telefone' : 'e-mail'}`,
        existing: { id: hit.id, name: hit.name },
      });
    }
  }

  // Flattens the consent-by join into a display name (never leaks the User row).
  private present({ whatsappConsentBy, ...client }: Client) {
    return {
      ...client,
      whatsappConsentByName: whatsappConsentBy
        ? `${whatsappConsentBy.firstName} ${whatsappConsentBy.lastName}`.trim()
        : null,
    };
  }

  private readonly withConsentBy = {
    relations: { whatsappConsentBy: true },
    select: { whatsappConsentBy: { firstName: true, lastName: true } },
  } as const;

  async create(clientData: ClientDto, organizationId: string, userId?: string) {
    const { whatsappConsent, ...fields } = clientData;
    await this.assertNotDuplicate(organizationId, fields);
    const client = this.clientRepository.create({
      ...withNullableIdentifier(fields),
      organization: { id: organizationId },
    });
    this.applyConsent(client, whatsappConsent, userId);
    return this.clientRepository.save(client);
  }

  async findAll(organizationId: string) {
    const rows = await this.clientRepository.find({
      where: { organization: { id: organizationId } },
      ...this.withConsentBy,
    });
    return rows.map((c) => this.present(c));
  }

  async findByIdentifier(identifier: string, organizationId: string) {
    console.log('client', { identifier, organizationId });
    const client = await this.clientRepository.findOne({
      where: { identifier, organization: { id: organizationId } },
      ...this.withConsentBy,
    });
    if (!client) {
      throw new NotFoundException('Client not found');
    }
    return this.present(client);
  }

  async update(
    id: string,
    clientData: UpdateClientDto,
    organizationId: string,
    userId?: string,
  ) {
    const client = await this.clientRepository.findOne({
      where: { id, organization: { id: organizationId } },
    });
    if (!client) {
      throw new NotFoundException('Client not found');
    }
    const { whatsappConsent, ...fields } = clientData;
    await this.assertNotDuplicate(
      organizationId,
      { phone: fields.phone, email: fields.email },
      id,
    );
    Object.assign(client, withNullableIdentifier(fields));
    this.applyConsent(client, whatsappConsent, userId);
    return this.clientRepository.save(client);
  }

  async remove(id: string, organizationId: string) {
    const client = await this.clientRepository.findOne({
      where: { id, organization: { id: organizationId } },
    });
    if (!client) {
      throw new NotFoundException('Client not found');
    }
    return this.clientRepository.remove(client);
  }

  /**
   * LGPD erase on request: personal data is replaced, appointments stay (no PII) for metrics.
   * Audited in the same transaction.
   */
  async anonymize(id: string, organizationId: string, userId: string) {
    return this.clientRepository.manager.transaction(async (em) => {
      const client = await em.findOne(Client, {
        where: { id, organization: { id: organizationId } },
      });
      if (!client) throw new NotFoundException('Client not found');
      Object.assign(client, {
        name: 'Cliente removido',
        // phone is NOT NULL and unique per org: a per-client placeholder
        phone: `removido-${client.id}`,
        email: null,
        identifier: null,
        waId: null,
        whatsappConsentAt: null,
        whatsappConsentByUserId: null,
        whatsappConsentSource: null,
        whatsappOptOutAt: null,
      });
      await em.save(client);
      await audit(em, organizationId, user(userId), 'client.anonymized', {
        type: 'client',
        id,
      });
      return { id, anonymized: true };
    });
  }
}
