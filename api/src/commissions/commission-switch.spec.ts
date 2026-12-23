import { ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CommissionLedgerService } from './commission-ledger.service';
import { CommissionsService } from './commissions.service';

// "Usar comissão" off: routes refuse with a clear code, the ledger writes nothing.
const dsWith = (settings: object | null) => {
  const transaction = jest.fn();
  const manager = {
    findOne: jest.fn().mockResolvedValue(settings),
    find: jest.fn(),
    query: jest.fn(),
  };
  return {
    ds: {
      manager,
      transaction,
      query: jest.fn(),
    } as unknown as DataSource,
    manager,
    transaction,
  };
};

describe('commission switch', () => {
  it.each([null, { enabled: false, includeRetainedDeposit: true }])(
    'refuses rules/statement/closings while off (%p)',
    async (settings) => {
      const { ds, manager } = dsWith(settings);
      const svc = new CommissionsService(ds);
      for (const call of [
        () => svc.listRules('o'),
        () => svc.statement('o', '2026-12-01', '2026-12-31'),
        () => svc.listClosings('o'),
        () =>
          svc.createAdjustment('o', 'u', {
            professionalId: 'p',
            amountCents: 100,
            reason: 'bônus meta',
          }),
      ]) {
        const err = await call().catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'COMMISSION_DISABLED',
        });
      }
      expect(manager.find).not.toHaveBeenCalled();
      expect(manager.query).not.toHaveBeenCalled();
    },
  );

  it('settings stay readable and default to off', async () => {
    const { ds } = dsWith(null);
    await expect(new CommissionsService(ds).getSettings('o')).resolves.toEqual({
      enabled: false,
      includeRetainedDeposit: false,
    });
  });

  it('ledger hooks are no-ops while off, even with the retained-deposit option on', async () => {
    const { ds, manager, transaction } = dsWith({
      enabled: false,
      includeRetainedDeposit: true,
    });
    const ledger = new CommissionLedgerService(ds);
    await ledger.reconcile('o', 'a', 'u');
    await ledger.onDepositRetained({
      organizationId: 'o',
      appointmentId: 'a',
      amountCents: 2000,
    });
    await ledger.onDepositRefunded({ organizationId: 'o', appointmentId: 'a' });
    expect(transaction).not.toHaveBeenCalled();
    expect(manager.query).not.toHaveBeenCalled();
    expect(manager.findOne).toHaveBeenCalledTimes(3); // only the settings reads
  });
});
