import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  ForbiddenException,
} from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiCreatedResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { GetUser } from '../common/decorators/get-user.decorator';
import { AppointmentDto } from './dto/appointment.dto';
import {
  UpdateAppointmentDto,
  UpdateStatusDto,
} from './dto/update-appointment.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { user } from '../common/audit/audit';
import { OrganizationEnabledGuard } from '../common/guards/organization-enabled.guard';

@ApiTags('appointments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, OrganizationEnabledGuard)
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @ApiOperation({ summary: 'Create a new appointment' })
  @ApiCreatedResponse({
    description: 'Appointment created successfully',
    type: AppointmentDto,
  })
  @ApiBody({ type: AppointmentDto })
  @Post('/:professionalId')
  @HttpCode(HttpStatus.CREATED)
  createAppointment(
    @Body() appointmentData: AppointmentDto,
    @Param('professionalId') professionalId: string,
    @GetUser('organizationId') organizationId: string,
  ) {
    return this.appointmentsService.createAppointment(
      appointmentData,
      organizationId,
      professionalId,
    );
  }

  @ApiOperation({
    summary: 'Edit time, professional and/or notes (any clinic user)',
  })
  @Patch('/:id/details')
  updateDetails(
    @Param('id') id: string,
    @Body() data: UpdateAppointmentDto,
    @GetUser('organizationId') organizationId: string,
    @GetUser('sub') userId: string,
  ) {
    return this.appointmentsService.updateDetails(
      id,
      organizationId,
      data,
      userId,
    );
  }

  @ApiOperation({ summary: 'Change status, incl. cancel (clinic admin only)' })
  @Patch('/:id/status')
  updateStatus(
    @Param('id') id: string,
    @Body() { status }: UpdateStatusDto,
    @GetUser('organizationId') organizationId: string,
    @GetUser('orgRole') orgRole: string,
    @GetUser('sub') userId: string,
  ) {
    if (orgRole !== 'admin') {
      throw new ForbiddenException('Only clinic admins can change status');
    }
    return this.appointmentsService.updateStatus(id, organizationId, status, {
      by: 'staff',
      actor: user(userId),
    });
  }

  @ApiOperation({ summary: 'Get all appointments' })
  @ApiResponse({
    status: 200,
    description: 'List of appointments',
    type: [AppointmentDto],
  })
  @Get()
  findAppointments(@GetUser('organizationId') organizationId: string) {
    return this.appointmentsService.findAppointments(organizationId);
  }

  @ApiOperation({ summary: 'Get all appointments' })
  @ApiResponse({
    status: 200,
    description: 'List of appointments',
    type: [AppointmentDto],
  })
  @Get('/:professionalId')
  findAppointmentsByProfessional(
    @GetUser('organizationId') organizationId: string,
    @Param('professionalId') professionalId: string,
  ) {
    return this.appointmentsService.findAppointmentsByProfessional(
      organizationId,
      professionalId,
    );
  }
}
