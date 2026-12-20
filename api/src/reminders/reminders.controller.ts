import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { UpdateReminderSettingsDto } from './dto/update-reminder-settings.dto';
import { RemindersAdminService } from './reminders-admin.service';

@ApiTags('reminders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard)
@Controller('reminders')
export class RemindersController {
  constructor(private readonly service: RemindersAdminService) {}

  @Get('settings')
  @ApiOperation({ summary: 'Reminder settings of the clinic' })
  getSettings(@GetUser('organizationId') organizationId: string) {
    return this.service.getSettings(organizationId);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Change reminder settings (clinic admin only)' })
  updateSettings(
    @Body() dto: UpdateReminderSettingsDto,
    @GetUser('organizationId') organizationId: string,
    @GetUser('orgRole') orgRole: string,
  ) {
    if (orgRole !== 'admin') {
      throw new ForbiddenException('Only clinic admins can change reminders');
    }
    return this.service.updateSettings(organizationId, dto);
  }

  @Get('preview')
  @ApiOperation({ summary: 'Rendered reminder e-mail and WhatsApp message' })
  preview(
    @GetUser('organizationId') organizationId: string,
    @Query('appointmentId') appointmentId?: string,
  ) {
    return this.service.preview(organizationId, appointmentId);
  }

  @Get('history')
  @ApiOperation({ summary: 'Reminder log of an appointment, or the latest' })
  history(
    @GetUser('organizationId') organizationId: string,
    @Query('appointmentId') appointmentId?: string,
    @Query('page') page?: string,
    @Query('channel') channel?: string,
  ) {
    return this.service.history(
      organizationId,
      appointmentId,
      Number(page) || 1,
      channel === 'email' || channel === 'whatsapp' ? channel : undefined,
    );
  }
}
