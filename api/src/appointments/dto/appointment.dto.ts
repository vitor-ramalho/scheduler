import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, IsNotEmpty, IsDateString, IsOptional } from 'class-validator';

export class AppointmentDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsUUID()
  @IsNotEmpty()
  clientId: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440001',
    description: 'Service of the same organization; sets endDate when omitted',
  })
  @IsOptional()
  @IsUUID()
  serviceId?: string;

  @ApiProperty({ example: '2024-03-26T10:00:00Z' })
  @IsDateString()
  @IsNotEmpty()
  startDate: Date;

  @ApiPropertyOptional({
    example: '2024-03-26T11:00:00Z',
    description:
      'Required unless serviceId is given (then start + durationMin)',
  })
  @IsOptional()
  @IsDateString()
  endDate?: Date;
}
