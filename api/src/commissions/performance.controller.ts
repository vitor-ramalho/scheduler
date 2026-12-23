import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PeriodQueryDto } from './dto/commission.dto';
import { PerformanceService } from './performance.service';

@ApiTags('performance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard, RolesGuard)
@Roles('admin')
@Controller('performance')
export class PerformanceController {
  constructor(private readonly service: PerformanceService) {}

  @Get()
  @ApiOperation({
    summary:
      'Atendimentos por profissional (always on, independent of commissions)',
  })
  report(
    @GetUser('organizationId') organizationId: string,
    @Query() { from, to }: PeriodQueryDto,
  ) {
    if (from > to) throw new BadRequestException('from must not be after to');
    return this.service.report(organizationId, from, to);
  }
}
