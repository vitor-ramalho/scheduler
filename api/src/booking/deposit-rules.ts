import { DepositSettings } from '../organizations/entities/organization.entity';
import { ServiceDepositOverride } from '../services/entities/service.entity';

export interface DepositInput {
  org: DepositSettings;
  service: { price: number | null; deposit: ServiceDepositOverride | null };
  professional: { depositMode: 'inherit' | 'off' };
  isNewClient: boolean;
}

export const priceCents = (price: number | null) =>
  price === null || price === undefined
    ? null
    : Math.round(Number(price) * 100);

/** Deposit to charge, in cents; 0 = no deposit. Pure: the whole rule lives here (PRD AC18). */
export function depositCents({
  org,
  service,
  professional,
  isNewClient,
}: DepositInput): number {
  if (!org.enabled) return 0;
  if (service.deposit && !service.deposit.enabled) return 0;
  if (professional.depositMode === 'off') return 0;
  if (org.onlyNewClients && !isNewClient) return 0;

  const kind = service.deposit?.kind ?? org.kind;
  const value = service.deposit?.value ?? org.value;
  const price = priceCents(service.price);
  let cents: number;
  if (kind === 'percent') {
    if (price === null || !(value > 0)) return 0;
    cents = Math.round((price * Math.min(value, 100)) / 100);
  } else {
    cents = Math.round(value);
  }
  if (price !== null) cents = Math.min(cents, price);
  return cents > 0 ? cents : 0;
}
