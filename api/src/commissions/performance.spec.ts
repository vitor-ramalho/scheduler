import { aggregatePerformance, PerformanceRow } from './performance';

const row = (
  professionalId: string,
  status: PerformanceRow['status'],
  priceCents: number | null,
): PerformanceRow => ({
  appointmentId: Math.random().toString(36),
  professionalId,
  startDate: new Date('2026-12-10T12:00:00Z'),
  status,
  priceCents,
  serviceName: 'Corte',
  clientName: 'Ana',
});

describe('aggregatePerformance', () => {
  const pros = [
    { id: 'a', name: 'Bruno' },
    { id: 'b', name: 'Carla' },
    { id: 'c', name: 'Diego' },
  ];

  it('counts per status, sums only realizado prices, average over priced ones, flags unpriced', () => {
    const r = aggregatePerformance(pros, [
      row('a', 'realizado', 5000),
      row('a', 'realizado', 3000),
      row('a', 'realizado', null),
      row('a', 'faltou', 5000),
      row('a', 'cancelado', null),
      row('b', 'realizado', 2500),
    ]);
    expect(r.professionals[0]).toMatchObject({
      professionalName: 'Bruno',
      realizados: 3,
      faltas: 1,
      cancelados: 1,
      revenueCents: 8000,
      averageTicketCents: 4000,
      unpriced: 1,
    });
    expect(r.professionals[0].appointments).toHaveLength(5);
    expect(r.professionals[1]).toMatchObject({
      realizados: 1,
      revenueCents: 2500,
      averageTicketCents: 2500,
    });
    // a professional without appointments still has a (zero) line
    expect(r.professionals[2]).toMatchObject({
      realizados: 0,
      revenueCents: 0,
      averageTicketCents: null,
      appointments: [],
    });
    expect(r.total).toEqual({
      realizados: 4,
      faltas: 1,
      cancelados: 1,
      revenueCents: 10500,
      averageTicketCents: 3500,
      unpriced: 1,
    });
  });
});
