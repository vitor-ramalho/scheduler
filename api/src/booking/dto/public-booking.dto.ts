import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PRO =
  /^(any|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export class PublicDaysQuery {
  @IsUUID()
  serviceId: string;

  @Matches(PRO)
  professionalId: string;
}

export class PublicSlotsQuery extends PublicDaysQuery {
  @Matches(DATE)
  date: string;
}

export class RescheduleSlotsQuery {
  @Matches(DATE)
  date: string;
}

export class CreatePublicBookingDto {
  @IsUUID()
  serviceId: string;

  @Matches(PRO)
  professionalId: string;

  @IsISO8601({ strict: true })
  start: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsString()
  @MaxLength(30)
  phone: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @IsBoolean()
  consent: boolean;

  // Honeypot: hidden from people, bots fill it. Must stay empty.
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

export class RescheduleDto {
  @IsDateString()
  start: string;
}
