import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappConnectionController } from './connection.controller';
import { WhatsappConnectionService } from './connection.service';
import { WhatsappConnection } from './entities/whatsapp-connection.entity';
import { WhatsappApiClient } from './whatsapp-api.client';
import { WhatsappInbound } from './whatsapp-inbound';
import { WhatsappWebhookController } from './webhook.controller';

@Module({
  imports: [TypeOrmModule.forFeature([WhatsappConnection, Organization])],
  controllers: [WhatsappConnectionController, WhatsappWebhookController],
  providers: [
    WhatsappApiClient,
    WhatsappConnectionService,
    WhatsappInbound,
    OrganizationEnabledGuard,
  ],
  exports: [WhatsappApiClient, WhatsappConnectionService, WhatsappInbound],
})
export class WhatsappModule {}
