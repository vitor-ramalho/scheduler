import {
  commissionCents,
  percentToBps,
  priceToCents,
  resolveBps,
} from './commission.logic';

describe('commission.logic', () => {
  it('converts prices to cents without float drift', () => {
    expect(priceToCents(45)).toBe(4500);
    expect(priceToCents(19.99)).toBe(1999);
    expect(priceToCents(0.07)).toBe(7);
    expect(priceToCents(1234.56)).toBe(123456);
    expect(priceToCents(null)).toBe(0);
    expect(priceToCents(undefined)).toBe(0);
  });

  it('converts percents to basis points and rejects out of range', () => {
    expect(percentToBps(40)).toBe(4000);
    expect(percentToBps(33.33)).toBe(3333);
    expect(percentToBps(12.35)).toBe(1235);
    expect(percentToBps(0)).toBe(0);
    expect(percentToBps(100)).toBe(10000);
    expect(() => percentToBps(100.01)).toThrow(RangeError);
    expect(() => percentToBps(-1)).toThrow(RangeError);
    expect(() => percentToBps(NaN)).toThrow(RangeError);
  });

  it('rounds the commission half-up in integer cents (AC13)', () => {
    expect(commissionCents(3333, 3333)).toBe(1111); // 1110.8889
    expect(commissionCents(1000, 1235)).toBe(124); // 123.5 → up
    expect(commissionCents(1000, 1234)).toBe(123); // 123.4 → down
    expect(commissionCents(4500, 4000)).toBe(1800);
    expect(commissionCents(4500, 0)).toBe(0);
    expect(commissionCents(4500, 10000)).toBe(4500);
    expect(commissionCents(0, 5000)).toBe(0);
    expect(commissionCents(99_999_999, 9999)).toBe(99_989_999); // large, still exact
    expect(() => commissionCents(-1, 100)).toThrow(RangeError);
    expect(() => commissionCents(1.5, 100)).toThrow(RangeError);
  });

  describe('resolveBps', () => {
    const overrides = new Map([
      ['s-override', 5000],
      ['s-zero', 0],
    ]);
    const rule = { enabled: true, defaultBps: 4000 };

    it('uses the per-service override, else the default (AC2)', () => {
      expect(resolveBps(rule, overrides, 's-override')).toBe(5000);
      expect(resolveBps(rule, overrides, 's-other')).toBe(4000);
      expect(resolveBps(rule, overrides, null)).toBe(4000);
    });

    it('keeps a 0% override instead of falling back to the default', () => {
      expect(resolveBps(rule, overrides, 's-zero')).toBe(0);
    });

    it('returns null when disabled or without a rule (AC10)', () => {
      expect(
        resolveBps({ ...rule, enabled: false }, overrides, 's-override'),
      ).toBeNull();
      expect(resolveBps(null, overrides, 's-override')).toBeNull();
    });
  });
});
