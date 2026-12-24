import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { configs } from './config';
import { AppointmentsModule } from './appointments/appointments.module';
import { ClientsModule } from './clients/clients.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { ProfessionalModule } from './professional/professional.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { BackofficeModule } from './backoffice/backoffice.module';
import { AdminManagementModule } from './admin-management/admin-management.module';
import { InternalAdminModule } from './internal-admin/internal-admin.module';
import { ServicesModule } from './services/services.module';
import { EmailModule } from './notification/email.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { BookingModule } from './booking/booking.module';
import { RemindersModule } from './reminders/reminders.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { ConversationModule } from './conversation/conversation.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: configs,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const databaseConfig =
          configService.get<TypeOrmModuleOptions>('database');
        if (!databaseConfig) {
          throw new Error('Database configuration is missing or invalid');
        }
        return databaseConfig;
      },
    }),
    AuthModule,
    UsersModule,
    AppointmentsModule,
    ClientsModule,
    OrganizationsModule,
    ProfessionalModule,
    DashboardModule,
    BackofficeModule,
    AdminManagementModule,
    InternalAdminModule,
    ServicesModule,
    EmailModule,
    WhatsappModule,
    BookingModule,
    RemindersModule,
    ConversationModule,
    IntegrationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
