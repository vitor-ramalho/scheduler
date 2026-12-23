import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { user } from '../common/audit/audit';
import { GetUser } from '../common/decorators/get-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { DepositService } from '../deposits/deposit.service';
import { BookingNotifier } from './booking-notifier';
import { BookingSettingsService } from './booking-settings.service';
import {
  PeriodQuery,
  ResolveDepositDto,
  UpdateBookingSettingsDto,
} from './dto/booking-settings.dto';

const adminOnly = (orgRole: string) => {
  if (orgRole !== 'admin')
    throw new ForbiddenException('Only clinic admins can do this');
};

@ApiTags('booking-settings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard)
@Controller()
export class BookingPanelController {
  constructor(
    private readonly settings: BookingSettingsService,
    private readonly deposits: DepositService,
    private readonly notifier: BookingNotifier,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
  ) {}

  @ApiOperation({ summary: 'Public link + deposit settings (all users read)' })
  @Get('booking-settings')
  get(@GetUser('organizationId') organizationId: string) {
    return this.settings.get(organizationId);
  }

  @ApiOperation({
    summary: 'Update public link + deposit settings (admin only)',
  })
  @Patch('booking-settings')
  update(
    @GetUser('organizationId') organizationId: string,
    @GetUser('orgRole') orgRole: string,
    @Body() dto: UpdateBookingSettingsDto,
  ) {
    adminOnly(orgRole);
    return this.settings.update(organizationId, dto);
  }

  @Get('booking-settings/report')
  report(
    @GetUser('organizationId') organizationId: string,
    @Query() q: PeriodQuery,
  ) {
    return this.settings.report(organizationId, q.from, q.to);
  }

  @Get('booking-settings/metrics')
  metrics(
    @GetUser('organizationId') organizationId: string,
    @Query() q: PeriodQuery,
  ) {
    return this.settings.metrics(organizationId, q.from, q.to);
  }

  @ApiOperation({
    summary: 'Deposits the customer reported as paid, waiting for the panel',
  })
  @Get('booking-settings/pending-deposits')
  pending(@GetUser('organizationId') organizationId: string) {
    return this.settings.pendingDeposits(organizationId);
  }

  @ApiOperation({ summary: 'Confirm the deposit arrived (any panel user)' })
  @Post('appointments/:id/deposit/confirm')
  @HttpCode(200)
  async confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('organizationId') organizationId: string,
    @GetUser('sub') userId: string,
  ) {
    const { deposit, changed } = await this.deposits.confirm(
      organizationId,
      id,
      user(userId),
    );
    if (changed)
      void this.loaded(id).then(
        (a) => a && this.notifier.depositConfirmed(a, deposit),
      );
    return deposit;
  }

  @ApiOperation({
    summary: 'Release a pending hold: slot becomes free (any panel user)',
  })
  @Post('appointments/:id/deposit/release')
  @HttpCode(200)
  async release(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser('organizationId') organizationId: string,
    @GetUser('sub') userId: string,
  ) {
    const deposit = await this.deposits.release(
      organizationId,
      id,
      user(userId),
    );
    void this.loaded(id).then((a) => a && this.notifier.depositExpired(a));
    return deposit;
  }

  @ApiOperation({
    summary:
      'Switch a settled deposit between devolvido and retido (admin only)',
  })
  @Post('appointments/:id/deposit/resolve')
  @HttpCode(200)
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveDepositDto,
    @GetUser('organizationId') organizationId: string,
    @GetUser('orgRole') orgRole: string,
    @GetUser('sub') userId: string,
  ) {
    adminOnly(orgRole);
    return this.deposits.resolve(
      organizationId,
      id,
      dto.to,
      dto.reason.trim(),
      user(userId),
    );
  }

  private loaded(id: string) {
    return this.appointments.findOne({
      where: { id },
      relations: ['client', 'professional', 'service', 'organization'],
    });
  }
}
