import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TENANT_STATUSES, type TenantStatus } from './tenant-status';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListTenantsQuery {
  @IsOptional()
  @IsIn(TENANT_STATUSES, {
    message: 'status deve ser pending, active ou suspended.',
  })
  status?: TenantStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100, { message: 'q pode ter até 100 caracteres.' })
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page deve ser um inteiro.' })
  @Min(1, { message: 'page deve ser ≥ 1.' })
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageSize deve ser um inteiro.' })
  @Min(1, { message: 'pageSize deve ser ≥ 1.' })
  @Max(100, { message: 'pageSize vai até 100.' })
  pageSize: number = 20;
}

export class SuspendTenantDto {
  // class-validator reports bottom-up; the filter shows the first message, so "required" goes last.
  @Transform(trim)
  @MaxLength(500, { message: 'reason pode ter até 500 caracteres.' })
  @IsString({ message: 'reason é obrigatório.' })
  @IsNotEmpty({ message: 'reason é obrigatório.' })
  reason: string;
}
