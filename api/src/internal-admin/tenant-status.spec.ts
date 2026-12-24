import { STATUS_SQL, TRANSITIONS, tenantStatus } from './tenant-status';

describe('tenantStatus', () => {
  const at = new Date('2026-01-01T00:00:00Z');
  it.each([
    [true, null, 'active'],
    [true, at, 'active'],
    [false, null, 'pending'],
    [false, at, 'suspended'],
  ] as const)('enabled=%s approvedAt=%s → %s', (enabled, approvedAt, want) => {
    expect(tenantStatus({ enabled, approvedAt })).toBe(want);
  });

  it('each action leaves exactly one status and lands on another', () => {
    expect(TRANSITIONS).toEqual({
      approve: { from: 'pending', to: 'active' },
      suspend: { from: 'active', to: 'suspended' },
      reactivate: { from: 'suspended', to: 'active' },
    });
  });

  it('has a SQL filter per status', () => {
    expect(Object.keys(STATUS_SQL).sort()).toEqual([
      'active',
      'pending',
      'suspended',
    ]);
  });
});
