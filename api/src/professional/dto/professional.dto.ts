import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString,
  IsEmail,
  IsOptional,
  IsNotEmpty,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { IsValidWorkingHours, WorkingHoursDto } from './working-hours.dto';

export class ProfessionalDto {
  @ApiProperty({ example: 'Jhon' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'email@mail.com' })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiProperty({ example: '1234567890' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({
    type: [WorkingHoursDto],
    example: [{ weekday: 1, start: '08:00', end: '12:00' }],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkingHoursDto)
  @IsValidWorkingHours()
  workingHours?: WorkingHoursDto[];
}

export class UpdateProfessionalDto extends PartialType(ProfessionalDto) {}
