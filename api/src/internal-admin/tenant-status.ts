import type { Organization } from '../organizations/entities/organization.entity';

export const TENANT_STATUSES = ['pending', 'active', 'suspended'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

// enabled wins; a disabled org is "suspended" only if it was ever approved (approvedAt, see the migration).
export const tenantStatus = (
  o: Pick<Organization, 'enabled' | 'approvedAt'>,
): TenantStatus =>
  o.enabled ? 'active' : o.approvedAt ? 'suspended' : 'pending';

// Same rule as tenantStatus, for WHERE clauses on alias "o".
export const STATUS_SQL: Record<TenantStatus, string> = {
  active: `o.enabled = true`,
  pending: `o.enabled = false AND o."approvedAt" IS NULL`,
  suspended: `o.enabled = false AND o."approvedAt" IS NOT NULL`,
};

export const TRANSITIONS = {
  approve: { from: 'pending', to: 'active' },
  suspend: { from: 'active', to: 'suspended' },
  reactivate: { from: 'suspended', to: 'active' },
} as const satisfies Record<string, { from: TenantStatus; to: TenantStatus }>;
export type TenantAction = keyof typeof TRANSITIONS;
