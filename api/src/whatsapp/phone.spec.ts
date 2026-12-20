import { normalizePhoneBR, toWaId } from './phone';

describe('normalizePhoneBR', () => {
  const stored = ['(11) 98765-4321', '11987654321', '1187654321'];

  it.each(['5511987654321', '551187654321'])(
    'wa_id %s matches every stored shape',
    (waId) => {
      const candidates = normalizePhoneBR(waId);
      for (const phone of stored) {
        const digits = phone.replace(/\D/g, '');
        expect(candidates).toContain(digits);
      }
    },
  );

  it('matches a stored 55-prefixed number and returns national first', () => {
    const c = normalizePhoneBR('+55 (11) 98765-4321');
    expect(c[0]).toBe('11987654321');
    expect(c).toContain('5511987654321');
    expect(c).toContain('551187654321');
  });

  it('does not strip a 55 DDD from a national number', () => {
    expect(normalizePhoneBR('55987654321')[0]).toBe('55987654321');
  });

  it('returns nothing for empty input', () => {
    expect(normalizePhoneBR('abc')).toEqual([]);
  });
});

describe('toWaId', () => {
  it('prefers the stored waId', () => {
    expect(toWaId({ waId: '551187654321', phone: '11987654321' })).toBe(
      '551187654321',
    );
  });
  it.each([
    ['(11) 98765-4321', '5511987654321'],
    ['1187654321', '551187654321'],
    ['+55 11 98765-4321', '5511987654321'],
  ])('%s -> %s', (phone, expected) => {
    expect(toWaId({ waId: null, phone })).toBe(expected);
  });
});
