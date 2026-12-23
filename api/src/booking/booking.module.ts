import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { AppointmentsModule } from '../appointments/appointments.module';
import { Client } from '../clients/entities/client.entity';
import { EmailModule } from '../notification/email.module';
import { Organization } from '../organizations/entities/organization.entity';
import { Professional } from '../professional/entities/professional.entity';
import { Service } from '../services/entities/service.entity';
import { BookingService } from './booking.service';
import { DepositsModule } from '../deposits/deposits.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Appointment,
      Client,
      Organization,
      Professional,
      Service,
    ]),
    AppointmentsModule,
    EmailModule,
    DepositsModule,
  ],
  providers: [BookingService],
  exports: [BookingService],
})
export class BookingModule {}
