// shortcut: one clinic time zone for every org (there is no per-organization timezone yet); add an
// organizations.timeZone column and pass it here when clinics outside Brasília time sign up.
export const CLINIC_TIME_ZONE = 'America/Sao_Paulo';

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: CLINIC_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** Wall-clock fields of `instant` in the clinic time zone (month is 1-based). */
function wallClock(instant: Date) {
  const p = Object.fromEntries(
    partsFormatter
      .formatToParts(instant)
      .filter((x) => x.type !== 'literal')
      .map((x) => [x.type, Number(x.value)]),
  );
  return p as Record<
    'year' | 'month' | 'day' | 'hour' | 'minute' | 'second',
    number
  >;
}

/** The instant of local midnight on year-month-day in the clinic time zone (month 1-based, may overflow). */
function zonedMidnight(year: number, month: number, day: number): Date {
  const asUtc = Date.UTC(year, month - 1, day);
  const w = wallClock(new Date(asUtc));
  const offset =
    Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - asUtc;
  return new Date(asUtc - offset);
}

/** [start, end) of the clinic's calendar day containing `now`. */
export function clinicDayRange(now: Date): [Date, Date] {
  const { year, month, day } = wallClock(now);
  return [zonedMidnight(year, month, day), zonedMidnight(year, month, day + 1)];
}

/** [start, end) of the clinic's calendar month `offset` months from the one containing `now`. */
export function clinicMonthRange(now: Date, offset = 0): [Date, Date] {
  const { year, month } = wallClock(now);
  return [
    zonedMidnight(year, month + offset, 1),
    zonedMidnight(year, month + offset + 1, 1),
  ];
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** [start of `from`, end of `to`) for inclusive clinic calendar dates YYYY-MM-DD. */
export function clinicDateRange(from: string, to: string): [Date, Date] {
  const parse = (s: string) => {
    const m = YMD.exec(s);
    if (!m) throw new RangeError(`invalid date: ${s}`);
    return [Number(m[1]), Number(m[2]), Number(m[3])] as const;
  };
  const [fy, fm, fd] = parse(from);
  const [ty, tm, td] = parse(to);
  return [zonedMidnight(fy, fm, fd), zonedMidnight(ty, tm, td + 1)];
}
