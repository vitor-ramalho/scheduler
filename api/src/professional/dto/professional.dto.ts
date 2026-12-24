import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString,
  IsEmail,
  IsOptional,
  IsNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsValidWorkingHours, WorkingHoursDto } from './working-hours.dto';

export class ProfessionalDto {
  @ApiProperty({ example: 'Jhon' })
  @IsString()
  @IsNotEmpty()
  name: string;

  // Optional: absent, null or '' (an empty form field) skip validation; the service stores them as null.
  @ApiPropertyOptional({ example: 'email@mail.com' })
  @ValidateIf((o: ProfessionalDto) => o.email != null && o.email !== '')
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ example: '1234567890' })
  @ValidateIf((o: ProfessionalDto) => o.phone != null && o.phone !== '')
  @IsString()
  phone?: string | null;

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

  @ApiPropertyOptional({
    description: 'Offered on the public link / bot',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  onlineVisible?: boolean;

  @ApiPropertyOptional({ enum: ['inherit', 'off'], default: 'inherit' })
  @IsOptional()
  @IsIn(['inherit', 'off'])
  depositMode?: 'inherit' | 'off';
}

export class UpdateProfessionalDto extends PartialType(ProfessionalDto) {}
