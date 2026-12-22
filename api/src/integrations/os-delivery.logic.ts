import { createHmac } from 'node:crypto';
import { Appointment } from '../appointments/entities/appointment.entity';
import { OsPayload } from './entities/os-delivery.entity';

// Delay before attempt N+1 after the Nth failure; once exhausted the row is failed.
export const BACKOFF_MS = [60_000, 300_000, 900_000, 3_600_000, 21_600_000];

export function nextDelayMs(attemptsDone: number): number | null {
  return BACKOFF_MS[attemptsDone - 1] ?? null;
}

// 2xx delivered; 4xx (except 408/429) permanent; everything else (5xx, network) retries.
export function classifyStatus(
  status: number | undefined,
): 'delivered' | 'permanent' | 'retry' {
  if (status === undefined) return 'retry';
  if (status >= 200 && status < 300) return 'delivered';
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return 'permanent';
  }
  return 'retry';
}

export function signRequest(key: string, timestamp: number, rawBody: string) {
  return createHmac('sha256', key)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
}

// Appointment must be loaded with client, professional and service.
export function buildPayload(appointment: Appointment): OsPayload {
  const { client, service, professional } = appointment;
  return {
    externalRef: `agendador:${appointment.id}`,
    client: {
      name: client.name,
      phone: client.phone,
      ...(client.email && { email: client.email }),
      ...(client.identifier && { document: client.identifier }),
    },
    items: [
      {
        description: service?.name ?? 'Atendimento',
        quantity: 1,
        unitPrice: service?.price ?? 0,
      },
    ],
    scheduledAt: new Date(appointment.startDate).toISOString(),
    professionalName: professional.name,
    ...(appointment.notes && { notes: appointment.notes }),
  };
}
