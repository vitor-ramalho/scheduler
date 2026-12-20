import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppointmentsModule } from '../appointments/appointments.module';
import { Appointment } from '../appointments/entities/appointment.entity';
import { BookingModule } from '../booking/booking.module';
import { Client } from '../clients/entities/client.entity';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { EmailModule } from '../notification/email.module';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { ReminderLog } from './entities/reminder-log.entity';
import { ReminderJob } from './reminder.job';
import { ReminderReplyHandler } from './reminder-reply.handler';
import { ReminderService } from './reminder.service';
import { RemindersAdminService } from './reminders-admin.service';
import { RemindersController } from './reminders.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([ReminderLog, Appointment, Client, Organization]),
    WhatsappModule,
    EmailModule,
    AppointmentsModule,
    BookingModule,
  ],
  controllers: [RemindersController],
  providers: [
    ReminderService,
    ReminderJob,
    ReminderReplyHandler,
    RemindersAdminService,
    OrganizationEnabledGuard,
  ],
})
export class RemindersModule {}
