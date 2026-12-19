import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  APPOINTMENT_STATUSES,
  AppointmentStatus,
} from '../entities/appointment.entity';

export class UpdateAppointmentDto {
  @ApiPropertyOptional({ example: '2024-03-26T10:00:00Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2024-03-26T11:00:00Z' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsOptional()
  @IsUUID()
  professionalId?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateStatusDto {
  @ApiPropertyOptional({ enum: APPOINTMENT_STATUSES })
  @IsNotEmpty()
  @IsEnum(APPOINTMENT_STATUSES)
  status: AppointmentStatus;
}
