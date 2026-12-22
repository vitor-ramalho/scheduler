import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UpdateCaixaIntegrationDto } from './dto/caixa-integration.dto';
import { IntegrationsService } from './integrations.service';

@ApiTags('integrations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard, RolesGuard)
@Roles('admin')
@Controller('integrations/caixa')
export class IntegrationsController {
  constructor(private readonly service: IntegrationsService) {}

  @Get()
  @ApiOperation({ summary: 'softV Caixa integration settings (key masked)' })
  get(@GetUser('organizationId') organizationId: string) {
    return this.service.get(organizationId);
  }

  @Put()
  @ApiOperation({ summary: 'Set Caixa URL / key (write-only) / enabled' })
  update(
    @GetUser('organizationId') organizationId: string,
    @Body() dto: UpdateCaixaIntegrationDto,
  ) {
    return this.service.update(organizationId, dto);
  }

  @Post('test')
  @ApiOperation({ summary: 'Validate the stored configuration' })
  test(@GetUser('organizationId') organizationId: string) {
    return this.service.test(organizationId);
  }

  @Get('deliveries')
  @ApiOperation({ summary: 'Last 20 OS deliveries' })
  deliveries(@GetUser('organizationId') organizationId: string) {
    return this.service.recentDeliveries(organizationId);
  }
}
