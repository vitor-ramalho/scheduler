import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BackofficeService } from './backoffice.service';
import { Organization } from '../organizations/entities/organization.entity';

// No controller: the old /api/backoffice routes are gone; internal-admin delegates enable/disable here.
@Module({
  imports: [TypeOrmModule.forFeature([Organization])],
  providers: [BackofficeService],
  exports: [BackofficeService],
})
export class BackofficeModule {}
