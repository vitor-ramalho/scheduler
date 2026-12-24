import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseFilters,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ConnectWhatsappDto } from '../whatsapp/dto/connect-whatsapp.dto';
import { ListTenantsQuery, SuspendTenantDto } from './dto';
import { InternalAdminExceptionFilter } from './internal-admin.filter';
import { InternalAdminService } from './internal-admin.service';
import {
  InternalAdminRequest,
  InternalTokenGuard,
} from './internal-token.guard';

type Req = InternalAdminRequest & { adminActor: string };

// Reached only over the Docker "edge" network (Caddy 404s /api/internal/* publicly). No user JWT here:
// the app has no global guards, so this guard is the only gate.
@ApiExcludeController()
@UseGuards(InternalTokenGuard)
@UseFilters(InternalAdminExceptionFilter)
@Controller('internal/admin/v1')
export class InternalAdminController {
  constructor(private readonly svc: InternalAdminService) {}

  @Get('health')
  health() {
    return this.svc.health();
  }

  @Get('stats')
  stats() {
    return this.svc.stats();
  }

  @Get('tenants')
  list(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: ListTenantsQuery,
  ) {
    return this.svc.list(query);
  }

  @Get('tenants/:id')
  detail(@Param('id') id: string) {
    return this.svc.detail(id);
  }

  @Post('tenants/:id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string, @Req() req: Req) {
    return this.svc.transition(id, 'approve', req.adminActor);
  }

  @Post('tenants/:id/suspend')
  @HttpCode(200)
  suspend(
    @Param('id') id: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    dto: SuspendTenantDto,
    @Req() req: Req,
  ) {
    return this.svc.transition(id, 'suspend', req.adminActor, dto.reason);
  }

  @Post('tenants/:id/reactivate')
  @HttpCode(200)
  reactivate(@Param('id') id: string, @Req() req: Req) {
    return this.svc.transition(id, 'reactivate', req.adminActor);
  }

  @Post('tenants/:id/whatsapp')
  connectWhatsapp(
    @Param('id') id: string,
    @Body() dto: ConnectWhatsappDto,
    @Req() req: Req,
  ) {
    return this.svc.connectWhatsapp(id, dto, req.adminActor);
  }

  @Delete('tenants/:id/whatsapp')
  @HttpCode(204)
  disconnectWhatsapp(@Param('id') id: string, @Req() req: Req) {
    return this.svc.disconnectWhatsapp(id, req.adminActor);
  }
}
