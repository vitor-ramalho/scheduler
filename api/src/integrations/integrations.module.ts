import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Organization } from '../organizations/entities/organization.entity';
import { OrganizationIntegration } from './entities/organization-integration.entity';
import { OsDelivery } from './entities/os-delivery.entity';
import { IntegrationsController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { OsDeliveryJob } from './os-delivery.job';
import { OsOutboxService } from './os-outbox.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OrganizationIntegration,
      OsDelivery,
      Organization,
    ]),
  ],
  controllers: [IntegrationsController],
  providers: [
    IntegrationsService,
    OsOutboxService,
    OsDeliveryJob,
    OrganizationEnabledGuard,
    RolesGuard,
  ],
  exports: [OsOutboxService],
})
export class IntegrationsModule {}
