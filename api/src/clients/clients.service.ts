import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from './entities/client.entity';
import { ClientDto, UpdateClientDto } from './dto/client.dto';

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
    if (consent === true && !client.whatsappConsentAt) {
      client.whatsappConsentAt = new Date();
      client.whatsappConsentByUserId = userId ?? null;
      client.whatsappConsentSource = 'recepcao';
    } else if (consent === false) {
      client.whatsappConsentAt = null;
      client.whatsappConsentByUserId = null;
      client.whatsappConsentSource = null;
    }
  }

  create(clientData: ClientDto, organizationId: string, userId?: string) {
    const { whatsappConsent, ...fields } = clientData;
    const client = this.clientRepository.create({
      ...fields,
      organization: { id: organizationId },
    });
    this.applyConsent(client, whatsappConsent, userId);
    return this.clientRepository.save(client);
  }

  findAll(organizationId: string) {
    return this.clientRepository.find({
      where: { organization: { id: organizationId } },
    });
  }

  async findByIdentifier(identifier: string, organizationId: string) {
    console.log('client', { identifier, organizationId });
    const client = await this.clientRepository.findOneBy({
      identifier,
      organization: { id: organizationId },
    });
    if (!client) {
      throw new NotFoundException('Client not found');
    }
    return client;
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
    Object.assign(client, fields);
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
}
