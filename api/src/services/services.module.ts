import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Service } from './entities/service.entity';
import { Professional } from '../professional/entities/professional.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { ServicesService } from './services.service';
import { ServicesController } from './services.controller';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';

@Module({
  imports: [TypeOrmModule.forFeature([Service, Professional, Organization])],
  controllers: [ServicesController],
  providers: [ServicesService, OrganizationEnabledGuard],
  exports: [TypeOrmModule],
})
export class ServicesModule {}
