// Pure money / rule helpers for commissions. All money is integer cents; percent is basis points (40.00% = 4000).

export interface RuleSnapshot {
  enabled: boolean;
  defaultBps: number;
}

/** Reais (2 decimals, as stored in services.price) → cents. null = unpriced → 0. */
export function priceToCents(price: number | null | undefined): number {
  return price == null ? 0 : Math.round(price * 100);
}

/** 0–100 with ≤ 2 decimals → basis points; the DTO validates the range, this guards the conversion. */
export function percentToBps(percent: number): number {
  const bps = Math.round(percent * 100);
  if (!Number.isFinite(percent) || bps < 0 || bps > 10000) {
    throw new RangeError(`percent out of range: ${percent}`);
  }
  return bps;
}

export const bpsToPercent = (bps: number) => bps / 100;

/** base × bps / 10000, rounded half-up, integer-only (base ≥ 0). */
export function commissionCents(baseCents: number, bps: number): number {
  if (!Number.isInteger(baseCents) || baseCents < 0) {
    throw new RangeError(`invalid base: ${baseCents}`);
  }
  return Math.floor((baseCents * bps + 5000) / 10000);
}

/** Override for the service wins; disabled or missing rule = no commission (null). */
export function resolveBps(
  rule: RuleSnapshot | null,
  overrides: ReadonlyMap<string, number>,
  serviceId: string | null,
): number | null {
  if (!rule?.enabled) return null;
  return (serviceId ? overrides.get(serviceId) : undefined) ?? rule.defaultBps;
}
