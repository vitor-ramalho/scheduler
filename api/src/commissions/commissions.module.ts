import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Organization } from '../organizations/entities/organization.entity';
import { Professional } from '../professional/entities/professional.entity';
import { Service } from '../services/entities/service.entity';
import { CommissionClosing } from './entities/commission-closing.entity';
import { CommissionEntry } from './entities/commission-entry.entity';
import { CommissionRule } from './entities/commission-rule.entity';
import { CommissionServiceRate } from './entities/commission-service-rate.entity';
import { CommissionSettings } from './entities/commission-settings.entity';
import { CommissionLedgerService } from './commission-ledger.service';
import { CommissionsController } from './commissions.controller';
import { CommissionsService } from './commissions.service';

@Module({
  imports: [
    // autoLoadEntities: an entity is only known to the app once some module registers it here.
    TypeOrmModule.forFeature([
      Organization,
      Professional,
      Service,
      CommissionSettings,
      CommissionRule,
      CommissionServiceRate,
      CommissionEntry,
      CommissionClosing,
    ]),
  ],
  controllers: [CommissionsController],
  providers: [
    CommissionsService,
    CommissionLedgerService,
    OrganizationEnabledGuard,
    RolesGuard,
  ],
  exports: [CommissionLedgerService],
})
export class CommissionsModule {}
