import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { WhatsappConnectionService } from './connection.service';

const REFRESH_EVERY_MS = 10 * 60 * 1000;

@ApiTags('whatsapp')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard)
@Controller('whatsapp/connection')
export class WhatsappConnectionController {
  constructor(private readonly connections: WhatsappConnectionService) {}

  @Get()
  @ApiOperation({ summary: 'WhatsApp connection status and template states' })
  async get(@GetUser('organizationId') organizationId: string) {
    await this.connections.refreshTemplates(organizationId, REFRESH_EVERY_MS);
    return this.connections.getPublic(organizationId);
  }
}
