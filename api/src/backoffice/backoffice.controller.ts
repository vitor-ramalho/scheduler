import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AdminGuard } from '../common/guards/admin.guard';
import { BackofficeService } from './backoffice.service';
import { WhatsappConnectionService } from '../whatsapp/connection.service';
import { ConnectWhatsappDto } from '../whatsapp/dto/connect-whatsapp.dto';

@ApiTags('Backoffice')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('backoffice')
export class BackofficeController {
  constructor(
    private readonly backofficeService: BackofficeService,
    private readonly whatsapp: WhatsappConnectionService,
  ) {}

  // Manual connection until Meta Embedded Signup exists.
  @Post('organizations/:id/whatsapp')
  @ApiOperation({ summary: 'Connect a clinic WhatsApp number (manual)' })
  connectWhatsapp(@Param('id') id: string, @Body() dto: ConnectWhatsappDto) {
    return this.whatsapp.connect(id, dto);
  }

  @Delete('organizations/:id/whatsapp')
  @HttpCode(204)
  @ApiOperation({ summary: 'Disconnect a clinic WhatsApp number' })
  disconnectWhatsapp(@Param('id') id: string) {
    return this.whatsapp.disconnect(id);
  }

  @Get('organizations')
  @ApiOperation({ summary: 'List all organizations for backoffice management' })
  @ApiResponse({
    status: 200,
    description: 'Organizations retrieved successfully',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          slug: { type: 'string' },
          identifier: { type: 'string' },
          phone: { type: 'string' },
          email: { type: 'string' },
          enabled: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          usersCount: { type: 'number' },
          clientsCount: { type: 'number' },
          appointmentsCount: { type: 'number' },
        },
      },
    },
  })
  async getOrganizations() {
    return this.backofficeService.getAllOrganizations();
  }

  @Get('organizations/:id')
  @ApiOperation({ summary: 'Get organization details by ID' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: 200,
    description: 'Organization details retrieved successfully',
  })
  async getOrganizationById(@Param('id') id: string) {
    return this.backofficeService.getOrganizationDetails(id);
  }

  @Patch('organizations/:id/enable')
  @ApiOperation({ summary: 'Enable an organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: 200,
    description: 'Organization enabled successfully',
  })
  async enableOrganization(@Param('id') id: string) {
    return this.backofficeService.enableOrganization(id);
  }

  @Patch('organizations/:id/disable')
  @ApiOperation({ summary: 'Disable an organization' })
  @ApiParam({ name: 'id', description: 'Organization ID' })
  @ApiResponse({
    status: 200,
    description: 'Organization disabled successfully',
  })
  async disableOrganization(@Param('id') id: string) {
    return this.backofficeService.disableOrganization(id);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get backoffice statistics' })
  @ApiResponse({
    status: 200,
    description: 'Statistics retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        totalOrganizations: { type: 'number' },
        enabledOrganizations: { type: 'number' },
        disabledOrganizations: { type: 'number' },
        totalUsers: { type: 'number' },
        totalAppointments: { type: 'number' },
      },
    },
  })
  async getStats() {
    return this.backofficeService.getStats();
  }
}
