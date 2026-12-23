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
import { PublicBookingController } from './public-booking.controller';
import { BookingPanelController } from './booking-panel.controller';
import { BookingSettingsService } from './booking-settings.service';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { PublicBookingService } from './public-booking.service';
import { BookingNotifier } from './booking-notifier';
import { DepositExpiry, DepositExpiryJob } from './deposit-expiry';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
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
    WhatsappModule,
  ],
  controllers: [PublicBookingController, BookingPanelController],
  providers: [
    BookingService,
    BookingNotifier,
    DepositExpiry,
    DepositExpiryJob,
    PublicBookingService,
    BookingSettingsService,
    OrganizationEnabledGuard,
  ],
  exports: [BookingService, BookingNotifier],
})
export class BookingModule {}
