import { WorkingHours } from '../professional/entities/professional.entity';

export interface Interval {
  start: Date;
  end: Date;
}

const MIN = 60_000;

function localParts(date: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, Number(p.value)]),
  );
  return parts as Record<
    'year' | 'month' | 'day' | 'hour' | 'minute' | 'second',
    number
  >;
}

// Offset (ms) of `timeZone` from UTC at the given instant, computed per date (no DST assumption).
function offsetMs(date: Date, timeZone: string) {
  const p = localParts(date, timeZone);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Wall-clock `YYYY-MM-DD` + `HH:mm` in `timeZone` -> the UTC instant. */
export function zonedToUtc(date: string, time: string, timeZone: string) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const first = guess - offsetMs(new Date(guess), timeZone);
  // re-evaluate at the candidate instant so a DST jump between guess and result is honoured
  return new Date(guess - offsetMs(new Date(first), timeZone));
}

/** Local calendar date `YYYY-MM-DD` of an instant in `timeZone`. */
export function localDate(date: Date, timeZone: string) {
  const p = localParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function addDays(date: string, days: number) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Weekday (0 = Sunday) of a calendar date; independent of the time zone. */
export function weekdayOf(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The next `days` local calendar dates, starting with the one containing `from`. */
export function localDays(from: Date, days: number, timeZone: string) {
  const first = localDate(from, timeZone);
  return Array.from({ length: days }, (_, i) => addDays(first, i));
}

export function availableSlots(opts: {
  workingHours: WorkingHours[];
  durationMin: number;
  busy: Interval[];
  from: Date;
  to: Date;
  now: Date;
  timeZone: string;
  leadMin?: number;
  stepMin?: number;
  // Minimum gap kept free on both sides of every busy interval.
  bufferMin?: number;
}): Date[] {
  const { workingHours, durationMin, busy, from, to, now, timeZone } = opts;
  const earliest = Math.max(
    from.getTime(),
    now.getTime() + (opts.leadMin ?? 120) * MIN,
  );
  const step = (opts.stepMin ?? 15) * MIN;
  const duration = durationMin * MIN;
  const buffer = (opts.bufferMin ?? 0) * MIN;
  const slots: Date[] = [];

  const lastDay = localDate(to, timeZone);
  for (
    let day = localDate(from, timeZone);
    day <= lastDay;
    day = addDays(day, 1)
  ) {
    const weekday = weekdayOf(day);
    for (const range of workingHours.filter((r) => r.weekday === weekday)) {
      const rangeStart = zonedToUtc(day, range.start, timeZone).getTime();
      const rangeEnd = zonedToUtc(day, range.end, timeZone).getTime();
      for (let t = rangeStart; t + duration <= rangeEnd; t += step) {
        if (t < earliest || t >= to.getTime()) continue;
        // touching intervals are allowed (same rule as assertNoConflict)
        const clash = busy.some(
          (b) =>
            t < b.end.getTime() + buffer &&
            t + duration + buffer > b.start.getTime(),
        );
        if (!clash) slots.push(new Date(t));
      }
    }
  }
  return slots.sort((a, b) => a.getTime() - b.getTime());
}
