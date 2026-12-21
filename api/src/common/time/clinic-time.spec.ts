import { clinicDayRange, clinicMonthRange } from './clinic-time';

describe('clinic time (America/Sao_Paulo)', () => {
  // Sunday 20/12/2026 22:00 BRT = Monday 21/12 01:00 UTC: the UTC day is already Monday.
  const sundayNight = new Date('2026-12-21T01:00:00Z');

  it('day range is the clinic day, not the UTC day', () => {
    expect(clinicDayRange(sundayNight).map((d) => d.toISOString())).toEqual([
      '2026-12-20T03:00:00.000Z',
      '2026-12-21T03:00:00.000Z',
    ]);
  });

  it('month ranges follow the clinic calendar, across years', () => {
    const lastNightOfYear = new Date('2027-01-01T01:00:00Z'); // 31/12 22h BRT
    expect(
      clinicMonthRange(lastNightOfYear).map((d) => d.toISOString()),
    ).toEqual(['2026-12-01T03:00:00.000Z', '2027-01-01T03:00:00.000Z']);
    expect(clinicMonthRange(lastNightOfYear, -11)[0].toISOString()).toBe(
      '2026-01-01T03:00:00.000Z',
    );
  });
});
