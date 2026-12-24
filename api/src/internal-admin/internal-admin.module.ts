import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BackofficeModule } from '../backoffice/backoffice.module';
import { Organization } from '../organizations/entities/organization.entity';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { InternalAdminController } from './internal-admin.controller';
import { InternalAdminService } from './internal-admin.service';
import { InternalTokenGuard } from './internal-token.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([Organization]),
    BackofficeModule,
    WhatsappModule,
  ],
  controllers: [InternalAdminController],
  providers: [InternalAdminService, InternalTokenGuard],
})
export class InternalAdminModule {}
