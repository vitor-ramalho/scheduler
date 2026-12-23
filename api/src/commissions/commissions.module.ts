import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Organization } from '../organizations/entities/organization.entity';
import { CommissionLedgerService } from './commission-ledger.service';
import { CommissionsController } from './commissions.controller';
import { CommissionsService } from './commissions.service';

@Module({
  imports: [TypeOrmModule.forFeature([Organization])],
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
