import { Appointment } from '../appointments/entities/appointment.entity';
import {
  buildCreditPayload,
  buildReversalPayload,
  describeFailure,
  nextCycle,
  toE164BR,
} from './loyalty-delivery.logic';

describe('loyalty-delivery logic', () => {
  it('normalizes BR phones to E.164 and rejects the rest', () => {
    expect(toE164BR('(31) 99999-0000')).toBe('+5531999990000');
    expect(toE164BR('5531999990000')).toBe('+5531999990000');
    expect(toE164BR('+55 31 3333-4444')).toBe('+553133334444');
    expect(toE164BR('3133334444')).toBe('+553133334444');
    for (const bad of [
      '',
      null,
      '12345',
      '00999990000',
      '31899990000',
      '+1 415 555 0100',
    ])
      expect(toE164BR(bad)).toBeNull();
  });

  it('picks the cycle: first credit 1, re-credit after reversal 2, no duplicates', () => {
    expect(nextCycle([], 'credit')).toBe(1);
    expect(nextCycle([], 'reversal')).toBeNull();
    const c1 = { cycle: 1, type: 'credit' as const };
    const r1 = { cycle: 1, type: 'reversal' as const };
    expect(nextCycle([c1], 'credit')).toBeNull();
    expect(nextCycle([c1], 'reversal')).toBe(1);
    expect(nextCycle([r1, c1], 'reversal')).toBeNull();
    expect(nextCycle([r1, c1], 'credit')).toBe(2);
    expect(nextCycle([{ cycle: 2, type: 'credit' }, r1], 'reversal')).toBe(2);
  });

  it('builds the contract body; reversal reuses the credit ref', () => {
    const appt = {
      id: 'a1',
      priceCents: 5000,
      client: { name: 'Maria', phone: '31999990000' },
    } as unknown as Appointment;
    const now = new Date('2027-01-10T17:00:00Z');
    const credit = buildCreditPayload(appt, 2, '+5531999990000', now);
    expect(credit).toEqual({
      externalRef: 'agendador:appointment:a1:2',
      type: 'credit',
      occurredAt: '2027-01-10T17:00:00.000Z',
      customer: { name: 'Maria', phone: '+5531999990000' },
      amountCents: 5000,
    });
    const free = buildCreditPayload(
      { ...appt, priceCents: null } as Appointment,
      1,
      '+5531999990000',
      now,
    );
    expect(free).not.toHaveProperty('amountCents');
    expect(buildReversalPayload(credit, now)).toEqual({
      ...credit,
      type: 'reversal',
    });
  });

  it('describes failures with the Caixa error code', () => {
    expect(describeFailure('HTTP 403', { code: 'MODULE_DISABLED' })).toBe(
      'HTTP 403 MODULE_DISABLED',
    );
    expect(describeFailure('HTTP 403', { message: 'TENANT_INACTIVE' })).toBe(
      'HTTP 403 TENANT_INACTIVE',
    );
    expect(describeFailure('HTTP 401', {})).toBe('HTTP 401');
    expect(describeFailure('Timeout', undefined)).toBe('Timeout');
  });
});
