import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  Matches,
  Max,
  Min,
  ValidationArguments,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class WorkingHoursDto {
  @ApiProperty({ example: 1, description: '0 (Sunday) - 6 (Saturday)' })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday: number;

  @ApiProperty({ example: '08:00' })
  @Matches(HHMM, { message: 'start must be HH:mm' })
  start: string;

  @ApiProperty({ example: '12:00' })
  @Matches(HHMM, { message: 'end must be HH:mm' })
  end: string;
}

// start < end for each range, and no overlap between ranges of the same weekday.
// HH:mm strings compare correctly as text.
export function IsValidWorkingHours(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'isValidWorkingHours',
      target: target.constructor,
      propertyName,
      options,
      validator: {
        validate(value: unknown) {
          if (!Array.isArray(value)) return false;
          const ranges = value.filter(
            (r: WorkingHoursDto | null): r is WorkingHoursDto =>
              !!r && HHMM.test(r.start) && HHMM.test(r.end),
          );
          if (ranges.some((r) => r.start >= r.end)) return false;
          const sorted = [...ranges].sort(
            (a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start),
          );
          return sorted.every(
            (r, i) =>
              i === 0 ||
              sorted[i - 1].weekday !== r.weekday ||
              sorted[i - 1].end <= r.start,
          );
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must have start < end and no overlapping ranges on the same weekday`;
        },
      },
    });
}
