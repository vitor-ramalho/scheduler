import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from './entities/appointment.entity';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { ClientsModule } from '../clients/clients.module';
import { ProfessionalModule } from 'src/professional/professional.module';
import { Organization } from '../organizations/entities/organization.entity';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { Professional } from '../professional/entities/professional.entity';
import { Service } from '../services/entities/service.entity';
import { IntegrationsModule } from '../integrations/integrations.module';
import { EmailModule } from '../notification/email.module';
import { DepositsModule } from '../deposits/deposits.module';
import { CommissionsModule } from '../commissions/commissions.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Appointment,
      Organization,
      Professional,
      Service,
    ]),
    ProfessionalModule,
    ClientsModule,
    EmailModule,
    IntegrationsModule,
    DepositsModule,
    CommissionsModule,
  ],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, OrganizationEnabledGuard],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
