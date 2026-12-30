import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Organization } from '../organizations/entities/organization.entity';
import { OrganizationIntegration } from './entities/organization-integration.entity';
import { LoyaltyDelivery } from './entities/loyalty-delivery.entity';
import { OsDelivery } from './entities/os-delivery.entity';
import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { OsDeliveryJob } from './os-delivery.job';
import { LoyaltyOutboxService } from './loyalty-outbox.service';
import { OsOutboxService } from './os-outbox.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OrganizationIntegration,
      OsDelivery,
      LoyaltyDelivery,
      Organization,
    ]),
  ],
  controllers: [IntegrationsController],
  providers: [
    IntegrationsService,
    OsOutboxService,
    LoyaltyOutboxService,
    OsDeliveryJob,
    OrganizationEnabledGuard,
    RolesGuard,
  ],
  exports: [OsOutboxService, LoyaltyOutboxService],
})
export class IntegrationsModule {}
