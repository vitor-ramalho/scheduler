import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  ValidateNested,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class ServiceDepositDto {
  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @IsIn(['fixed', 'percent'])
  kind?: 'fixed' | 'percent';

  // cents when fixed, 1-100 when percent (a larger percent is capped at 100 by the rule)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  value?: number;
}

export class ServiceDto {
  @ApiProperty({ example: 'Consulta' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 30, minimum: 5, maximum: 600 })
  @IsInt()
  @Min(5)
  @Max(600)
  durationMin: number;

  @ApiPropertyOptional({ example: 150.5, description: 'Price in BRL' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999)
  price?: number | null;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    description: 'Offered on the public link / bot',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  onlineVisible?: boolean;

  @ApiPropertyOptional({
    description: 'Hide the price on the public link',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  hidePrice?: boolean;

  @ApiPropertyOptional({
    type: ServiceDepositDto,
    nullable: true,
    description: 'null = follow the organization rule',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ServiceDepositDto)
  deposit?: ServiceDepositDto | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['550e8400-e29b-41d4-a716-446655440000'],
    description: 'Professionals of the same organization who perform it',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  professionalIds?: string[];
}

export class UpdateServiceDto extends PartialType(ServiceDto) {}
