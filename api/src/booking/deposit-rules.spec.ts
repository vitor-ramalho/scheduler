import { DEFAULT_DEPOSIT } from '../organizations/entities/organization.entity';
import { depositCents, DepositInput } from './deposit-rules';

const base: DepositInput = {
  org: { ...DEFAULT_DEPOSIT, enabled: true, kind: 'fixed', value: 2000 },
  service: { price: 50, deposit: null },
  professional: { depositMode: 'inherit' },
  isNewClient: true,
};
const run = (p: Partial<DepositInput>, org?: Partial<DepositInput['org']>) =>
  depositCents({ ...base, ...p, org: { ...base.org, ...org } });

describe('depositCents', () => {
  it('org default fixed amount', () => expect(run({})).toBe(2000));
  it('org disabled = none', () => expect(run({}, { enabled: false })).toBe(0));
  it('service override off = none', () =>
    expect(run({ service: { price: 50, deposit: { enabled: false } } })).toBe(
      0,
    ));
  it('service override amount wins', () =>
    expect(
      run({
        service: {
          price: 50,
          deposit: { enabled: true, kind: 'percent', value: 30 },
        },
      }),
    ).toBe(1500));
  it('professional off = none', () =>
    expect(run({ professional: { depositMode: 'off' } })).toBe(0));
  it('only new clients: returning client = none, new = charged', () => {
    expect(run({ isNewClient: false }, { onlyNewClients: true })).toBe(0);
    expect(run({ isNewClient: true }, { onlyNewClients: true })).toBe(2000);
  });
  it('percent rounds to cents', () => {
    expect(
      run(
        { service: { price: 33.33, deposit: null } },
        { kind: 'percent', value: 10 },
      ),
    ).toBe(333);
  });
  it('percent without price = none', () =>
    expect(
      run(
        { service: { price: null, deposit: null } },
        { kind: 'percent', value: 50 },
      ),
    ).toBe(0));
  it('never above the service price', () =>
    expect(
      run({ service: { price: 10, deposit: null } }, { value: 5000 }),
    ).toBe(1000));
  it('fixed without price is allowed', () =>
    expect(run({ service: { price: null, deposit: null } })).toBe(2000));
  it('zero value = none', () => expect(run({}, { value: 0 })).toBe(0));
});
