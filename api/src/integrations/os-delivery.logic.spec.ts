import { createHmac } from 'node:crypto';
import { Appointment } from '../appointments/entities/appointment.entity';
import {
  buildPayload,
  classifyStatus,
  nextDelayMs,
  signRequest,
} from './os-delivery.logic';

describe('os-delivery logic', () => {
  const appt = {
    id: 'a1',
    startDate: new Date('2026-01-02T13:00:00Z'),
    notes: 'obs',
    client: { name: 'Ana', phone: '5531999', email: null, identifier: '123' },
    professional: { name: 'Dr. Bia' },
    service: { name: 'Consulta', price: 150.5 },
  } as unknown as Appointment;

  it('maps the appointment to the inbound contract', () => {
    expect(buildPayload(appt)).toEqual({
      externalRef: 'agendador:a1',
      client: { name: 'Ana', phone: '5531999', document: '123' },
      items: [{ description: 'Consulta', quantity: 1, unitPrice: 150.5 }],
      scheduledAt: '2026-01-02T13:00:00.000Z',
      professionalName: 'Dr. Bia',
      notes: 'obs',
    });
  });

  it('uses price 0 and a fallback description without a priced service', () => {
    const p = buildPayload({
      ...appt,
      service: null,
    } as unknown as Appointment);
    expect(p.items[0]).toEqual({
      description: 'Atendimento',
      quantity: 1,
      unitPrice: 0,
    });
    const q = buildPayload({
      ...appt,
      service: { name: 'X', price: null },
    } as unknown as Appointment);
    expect(q.items[0].unitPrice).toBe(0);
  });

  it('signs hex hmac_sha256(key, `${ts}.${body}`)', () => {
    const sig = signRequest('sk_live_k', 1700000000, '{"a":1}');
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(sig).toBe(
      createHmac('sha256', 'sk_live_k')
        .update('1700000000.{"a":1}')
        .digest('hex'),
    );
  });

  it('classifies statuses', () => {
    expect(classifyStatus(201)).toBe('delivered');
    expect(classifyStatus(200)).toBe('delivered');
    for (const s of [400, 401, 403, 404])
      expect(classifyStatus(s)).toBe('permanent');
    for (const s of [408, 429, 500, 503, undefined])
      expect(classifyStatus(s)).toBe('retry');
  });

  it('backs off 1m,5m,15m,1h,6h then gives up', () => {
    expect([1, 2, 3, 4, 5].map(nextDelayMs)).toEqual([
      60_000, 300_000, 900_000, 3_600_000, 21_600_000,
    ]);
    expect(nextDelayMs(6)).toBeNull();
  });
});
