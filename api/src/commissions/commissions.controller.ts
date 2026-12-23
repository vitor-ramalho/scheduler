import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { CommissionsService } from './commissions.service';
import {
  ClosingsQueryDto,
  CreateAdjustmentDto,
  CreateClosingDto,
  PeriodQueryDto,
  UpdateCommissionRuleDto,
  UpdateCommissionSettingsDto,
} from './dto/commission.dto';

@ApiTags('commissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard, RolesGuard)
@Roles('admin')
@Controller('commissions')
export class CommissionsController {
  constructor(private readonly service: CommissionsService) {}

  @Get('settings')
  getSettings(@GetUser('organizationId') organizationId: string) {
    return this.service.getSettings(organizationId);
  }

  @Put('settings')
  updateSettings(
    @GetUser('organizationId') organizationId: string,
    @Body() dto: UpdateCommissionSettingsDto,
  ) {
    return this.service.updateSettings(organizationId, dto);
  }

  @Get('rules')
  @ApiOperation({ summary: 'Commission rule of every professional of the org' })
  listRules(@GetUser('organizationId') organizationId: string) {
    return this.service.listRules(organizationId);
  }

  @Put('rules/:professionalId')
  @ApiOperation({
    summary: 'Set enabled + default % and replace the per-service overrides',
  })
  updateRule(
    @GetUser('organizationId') organizationId: string,
    @Param('professionalId', ParseUUIDPipe) professionalId: string,
    @Body() dto: UpdateCommissionRuleDto,
  ) {
    return this.service.updateRule(organizationId, professionalId, dto);
  }

  @Get('statement')
  @ApiOperation({
    summary: 'Totals + entries per professional for an inclusive date range',
  })
  statement(
    @GetUser('organizationId') organizationId: string,
    @Query() { from, to }: PeriodQueryDto,
  ) {
    if (from > to) throw new BadRequestException('from must not be after to');
    return this.service.statement(organizationId, from, to);
  }

  @Post('adjustments')
  @ApiOperation({ summary: 'Manual bônus/desconto with a mandatory reason' })
  createAdjustment(
    @GetUser('organizationId') organizationId: string,
    @GetUser('sub') userId: string,
    @Body() dto: CreateAdjustmentDto,
  ) {
    return this.service.createAdjustment(organizationId, userId, dto);
  }

  @Post('closings')
  @ApiOperation({
    summary:
      'Mark a professional as paid: locks the unpaid entries up to the period end',
  })
  createClosing(
    @GetUser('organizationId') organizationId: string,
    @GetUser('sub') userId: string,
    @Body() dto: CreateClosingDto,
  ) {
    return this.service.createClosing(organizationId, userId, dto);
  }

  @Get('closings')
  listClosings(
    @GetUser('organizationId') organizationId: string,
    @Query() { professionalId }: ClosingsQueryDto,
  ) {
    return this.service.listClosings(organizationId, professionalId);
  }

  @Get('closings/:id')
  getClosing(
    @GetUser('organizationId') organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.getClosing(organizationId, id);
  }
}
