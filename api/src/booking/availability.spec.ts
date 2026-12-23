import {
  addDays,
  availableSlots,
  localDate,
  localDays,
  zonedToUtc,
} from './availability';

const TZ = 'America/Sao_Paulo';
// 2031-05-05 is a Monday (weekday 1)
const day = {
  from: new Date('2031-05-05T00:00:00Z'),
  to: new Date('2031-05-06T00:00:00Z'),
};
const base = {
  workingHours: [
    { weekday: 1, start: '08:00', end: '12:00' },
    { weekday: 1, start: '14:00', end: '18:00' },
  ],
  durationMin: 30,
  busy: [],
  ...day,
  now: new Date('2031-01-01T00:00:00Z'),
  timeZone: TZ,
};
const hhmm = (d: Date) => d.toISOString().slice(11, 16);
// Sao Paulo is UTC-3: local 08:00 = 11:00Z
const local = (slots: Date[]) =>
  slots.map((d) => hhmm(new Date(d.getTime() - 3 * 3600_000)));

describe('availableSlots', () => {
  it('lists every 15 min inside both ranges for a 30-min service', () => {
    const slots = local(availableSlots(base));
    expect(slots[0]).toBe('08:00');
    expect(slots).toContain('11:30');
    expect(slots).not.toContain('11:45');
    expect(slots).not.toContain('12:00');
    expect(slots).toContain('14:00');
    expect(slots[slots.length - 1]).toBe('17:30');
    expect(slots).toHaveLength(2 * 15);
  });

  it('keeps a 90-min service inside the range', () => {
    const slots = local(availableSlots({ ...base, durationMin: 90 }));
    expect(slots.filter((s) => s < '12:00').pop()).toBe('10:30');
  });

  it('drops overlapping starts but allows touching intervals', () => {
    const busy = [
      {
        start: new Date('2031-05-05T13:00:00Z'), // 10:00 local
        end: new Date('2031-05-05T13:30:00Z'), // 10:30 local
      },
    ];
    const slots = local(availableSlots({ ...base, busy }));
    expect(slots).not.toContain('09:45'); // 09:45-10:15 overlaps
    expect(slots).not.toContain('10:00');
    expect(slots).not.toContain('10:15');
    expect(slots).toContain('09:30'); // ends exactly at 10:00
    expect(slots).toContain('10:30'); // starts exactly at 10:30
  });

  it('honours the lead time', () => {
    const now = new Date('2031-05-05T11:00:00Z'); // 08:00 local, lead 120 -> 10:00
    const slots = local(availableSlots({ ...base, now }));
    expect(slots[0]).toBe('10:00');
  });

  it('keeps bufferMin free on both sides of a busy interval', () => {
    // busy 09:00-09:30 local (12:00Z-12:30Z), 15-min buffer
    const busy = [
      {
        start: new Date('2031-05-05T12:00:00Z'),
        end: new Date('2031-05-05T12:30:00Z'),
      },
    ];
    const plain = local(availableSlots({ ...base, busy }));
    expect(plain).toContain('08:30');
    expect(plain).toContain('09:30');
    const buffered = local(availableSlots({ ...base, busy, bufferMin: 15 }));
    expect(buffered).not.toContain('08:30'); // ends 09:00, needs 15 min before busy
    expect(buffered).toContain('08:15');
    expect(buffered).not.toContain('09:30');
    expect(buffered).toContain('09:45');
  });

  it('returns nothing on a day without ranges', () => {
    expect(
      availableSlots({
        ...base,
        from: new Date('2031-05-06T00:00:00Z'),
        to: new Date('2031-05-07T00:00:00Z'),
      }),
    ).toEqual([]);
  });
});

describe('time zone helpers', () => {
  it('08:00 in Sao Paulo is 11:00Z', () => {
    expect(zonedToUtc('2031-05-05', '08:00', TZ).toISOString()).toBe(
      '2031-05-05T11:00:00.000Z',
    );
  });

  it('computes the offset per date (UTC+1 zone)', () => {
    expect(
      zonedToUtc('2031-01-05', '08:00', 'Europe/Lisbon').toISOString(),
    ).toBe('2031-01-05T08:00:00.000Z');
    expect(
      zonedToUtc('2031-07-05', '08:00', 'Europe/Lisbon').toISOString(),
    ).toBe('2031-07-05T07:00:00.000Z');
  });

  it('a late-evening local slot lands on the right local weekday', () => {
    // Tuesday 2031-05-06 22:00 local = Wednesday 01:00Z
    const slots = availableSlots({
      ...base,
      workingHours: [{ weekday: 2, start: '22:00', end: '23:00' }],
      from: new Date('2031-05-06T03:00:00Z'),
      to: new Date('2031-05-07T03:00:00Z'),
    });
    expect(slots[0].toISOString()).toBe('2031-05-07T01:00:00.000Z');
    expect(localDate(slots[0], TZ)).toBe('2031-05-06');
  });

  it('localDays starts at the clinic-local date, not the UTC one', () => {
    // 01:00Z on the 7th is still the 6th in Sao Paulo
    expect(localDays(new Date('2031-05-07T01:00:00Z'), 3, TZ)).toEqual([
      '2031-05-06',
      '2031-05-07',
      '2031-05-08',
    ]);
    expect(addDays('2031-12-31', 1)).toBe('2032-01-01');
  });
});
