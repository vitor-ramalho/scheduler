import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingModule } from '../booking/booking.module';
import { Client } from '../clients/entities/client.entity';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { ConversationController } from './conversation.controller';
import { ConversationService } from './conversation.service';
import { ConversationStore } from './conversation.store';
import { WhatsappConversation } from './entities/whatsapp-conversation.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([WhatsappConversation, Organization, Client]),
    WhatsappModule,
    BookingModule,
  ],
  controllers: [ConversationController],
  providers: [ConversationService, ConversationStore, OrganizationEnabledGuard],
})
export class ConversationModule {}
