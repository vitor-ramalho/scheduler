import { Appointment } from '../appointments/entities/appointment.entity';
import { DDD } from '../whatsapp/phone';
import {
  LoyaltyEventType,
  LoyaltyPayload,
} from './entities/loyalty-delivery.entity';

/** BR phone (mobile or landline, with/without 55) as E.164 "+55…"; null when it is not a BR number. */
export function toE164BR(input: string | null | undefined): string | null {
  let d = (input ?? '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55'))
    d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  if (!DDD.has(d.slice(0, 2))) return null;
  if (d.length === 11 && d[2] !== '9') return null;
  return `+55${d}`;
}

/**
 * Cycle the next event belongs to, or null when nothing should be enqueued.
 * credit: first ever → 1; after a reversed cycle → next cycle; already credited → null.
 * reversal: only for the latest cycle's credit, once.
 */
export function nextCycle(
  rows: { cycle: number; type: LoyaltyEventType }[],
  type: LoyaltyEventType,
): number | null {
  const latest = Math.max(0, ...rows.map((r) => r.cycle));
  const has = (t: LoyaltyEventType) =>
    rows.some((r) => r.cycle === latest && r.type === t);
  if (type === 'credit') {
    if (latest === 0) return 1;
    return has('reversal') ? latest + 1 : null;
  }
  return latest > 0 && has('credit') && !has('reversal') ? latest : null;
}

export function externalRef(appointmentId: string, cycle: number) {
  return `agendador:appointment:${appointmentId}:${cycle}`;
}

// Appointment loaded with client; priceCents is the snapshot taken on entering realizado.
export function buildCreditPayload(
  appointment: Appointment,
  cycle: number,
  phone: string,
  now = new Date(),
): LoyaltyPayload {
  return {
    externalRef: externalRef(appointment.id, cycle),
    type: 'credit',
    occurredAt: now.toISOString(),
    customer: { name: appointment.client.name, phone },
    ...(appointment.priceCents != null && {
      amountCents: appointment.priceCents,
    }),
  };
}

// Reversal reuses the credit's ref and customer so the Caixa matches it to that credit.
export function buildReversalPayload(
  credit: LoyaltyPayload,
  now = new Date(),
): LoyaltyPayload {
  return { ...credit, type: 'reversal', occurredAt: now.toISOString() };
}

// "HTTP 403 MODULE_DISABLED": keeps the Caixa's error code visible without dumping the body.
export function describeFailure(error: string, data: unknown): string {
  const d = (data ?? {}) as { code?: unknown; message?: unknown };
  const code =
    typeof d.code === 'string'
      ? d.code
      : typeof d.message === 'string'
        ? d.message
        : '';
  return (code ? `${error} ${code}` : error).slice(0, 500);
}
