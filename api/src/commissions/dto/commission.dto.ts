import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import {
  PAYMENT_METHODS,
  PaymentMethod,
} from '../entities/commission-closing.entity';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

// Rejects 2026-02-30 etc.: the round-trip must give the same calendar date.
@ValidatorConstraint({ name: 'realDate' })
class RealDate implements ValidatorConstraintInterface {
  validate(v: unknown) {
    if (typeof v !== 'string' || !YMD.test(v)) return false;
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }
  defaultMessage() {
    return '$property must be a real date YYYY-MM-DD';
  }
}

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateCommissionSettingsDto {
  @ApiProperty({ required: false, description: '"Usar comissão" (org switch)' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  includeRetainedDeposit?: boolean;
}

const Percent = () =>
  applyDecorators(IsNumber({ maxDecimalPlaces: 2 }), Min(0), Max(100));

export class ServiceRateDto {
  @ApiProperty()
  @IsUUID()
  serviceId: string;

  @ApiProperty({ example: 50 })
  @Percent()
  percent: number;
}

export class UpdateCommissionRuleDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({ example: 40, description: '0–100, up to 2 decimals' })
  @Percent()
  defaultPercent: number;

  @ApiProperty({
    type: [ServiceRateDto],
    description: 'Replaces all overrides',
  })
  @IsArray()
  @ArrayUnique((o: ServiceRateDto) => o.serviceId)
  @ValidateNested({ each: true })
  @Type(() => ServiceRateDto)
  overrides: ServiceRateDto[];
}

export class PeriodQueryDto {
  @ApiProperty({ example: '2026-12-01' })
  @Validate(RealDate)
  from: string;

  @ApiProperty({ example: '2026-12-31', description: 'Inclusive' })
  @Validate(RealDate)
  to: string;
}

export class CreateAdjustmentDto {
  @ApiProperty()
  @IsUUID()
  professionalId: string;

  @ApiProperty({
    example: -2000,
    description: 'Signed cents; bônus > 0, desconto < 0',
  })
  @IsInt()
  @NotEquals(0)
  @Min(-100_000_000)
  @Max(100_000_000)
  amountCents: number;

  @ApiProperty({ example: 'Bônus de fim de ano' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason: string;

  @ApiPropertyOptional({
    example: '2026-12-20',
    description: 'Defaults to now',
  })
  @IsOptional()
  @Validate(RealDate)
  date?: string;
}

export class CreateClosingDto extends PeriodQueryDto {
  @ApiProperty()
  @IsUUID()
  professionalId: string;

  @ApiProperty({ example: '2026-12-31' })
  @Validate(RealDate)
  paidAt: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ClosingsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  professionalId?: string;
}
