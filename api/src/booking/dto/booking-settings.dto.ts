import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PIX_KEY_TYPES,
  PixKeyType,
} from '../../organizations/entities/organization.entity';

export class DepositSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsIn(['fixed', 'percent']) kind?: 'fixed' | 'percent';
  // cents when fixed, 1-100 when percent (checked in the service)
  @IsOptional() @IsInt() @Min(1) @Max(100_000_000) value?: number;
  @IsOptional() @IsInt() @Min(5) @Max(1440) deadlineMin?: number;
  @IsOptional() @IsBoolean() onlyNewClients?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(720) refundMinNoticeH?: number;
  @IsOptional() @IsString() @MaxLength(1000) policyText?: string | null;
}

export class PixDto {
  @IsIn(PIX_KEY_TYPES) keyType: PixKeyType;
  @IsString() @MaxLength(77) key: string;
  @IsString() @MaxLength(60) merchantName: string;
  @IsString() @MaxLength(40) city: string;
}

export class UpdateBookingSettingsDto {
  @IsOptional() @IsString() @MaxLength(60) slug?: string;
  @IsOptional() @IsBoolean() publicEnabled?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10080) minNoticeMin?: number;
  @IsOptional() @IsInt() @Min(1) @Max(90) maxDays?: number;
  @IsOptional() @IsInt() @Min(0) @Max(120) bufferMin?: number;
  @IsOptional() @IsInt() @Min(0) @Max(168) cancelMinNoticeH?: number;
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) color?: string | null;
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  logoUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(300) description?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => DepositSettingsDto)
  deposit?: DepositSettingsDto;
  @IsOptional() @ValidateNested() @Type(() => PixDto) pix?: PixDto;
}

export class PeriodQuery {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) from: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) to: string; // inclusive local date
}

export class ResolveDepositDto {
  @IsIn(['devolvido', 'retido']) to: 'devolvido' | 'retido';
  @IsString() @MaxLength(500) @Matches(/\S/) reason: string;
}
