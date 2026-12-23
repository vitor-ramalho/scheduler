// "Atendimentos por profissional": always on, independent of the commission switch. Never reads the ledger.

export interface PerformanceRow {
  appointmentId: string;
  professionalId: string;
  startDate: Date;
  status: 'realizado' | 'faltou' | 'cancelado';
  priceCents: number | null;
  serviceName: string | null;
  clientName: string | null;
}

export interface ProfessionalPerformance {
  professionalId: string;
  professionalName: string;
  realizados: number;
  faltas: number;
  cancelados: number;
  revenueCents: number;
  /** revenue / priced realizados; null when none was priced */
  averageTicketCents: number | null;
  /** realizados without a price snapshot: counted, revenue 0 */
  unpriced: number;
  appointments: Omit<PerformanceRow, 'professionalId'>[];
}

type Totals = Omit<
  ProfessionalPerformance,
  'professionalId' | 'professionalName' | 'appointments'
>;

function totals(rows: Pick<PerformanceRow, 'status' | 'priceCents'>[]): Totals {
  const done = rows.filter((r) => r.status === 'realizado');
  const priced = done.filter((r) => r.priceCents !== null);
  const revenueCents = priced.reduce((a, r) => a + (r.priceCents as number), 0);
  return {
    realizados: done.length,
    faltas: rows.filter((r) => r.status === 'faltou').length,
    cancelados: rows.filter((r) => r.status === 'cancelado').length,
    revenueCents,
    averageTicketCents: priced.length
      ? Math.round(revenueCents / priced.length)
      : null,
    unpriced: done.length - priced.length,
  };
}

/** One line per professional (every professional of the org, zeros included) plus the total row. */
export function aggregatePerformance(
  professionals: { id: string; name: string }[],
  rows: PerformanceRow[],
) {
  const list: ProfessionalPerformance[] = professionals.map((p) => {
    const mine = rows.filter((r) => r.professionalId === p.id);
    return {
      professionalId: p.id,
      professionalName: p.name,
      ...totals(mine),
      appointments: mine.map((r) => ({
        appointmentId: r.appointmentId,
        startDate: r.startDate,
        status: r.status,
        priceCents: r.priceCents,
        serviceName: r.serviceName,
        clientName: r.clientName,
      })),
    };
  });
  return { professionals: list, total: totals(rows) };
}
