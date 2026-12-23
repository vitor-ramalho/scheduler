import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from '../common/audit/audit-log.entity';
import { DepositService } from './deposit.service';
import { AppointmentDeposit } from './entities/appointment-deposit.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AppointmentDeposit, AuditLog])],
  providers: [DepositService],
  exports: [DepositService, TypeOrmModule],
})
export class DepositsModule {}
