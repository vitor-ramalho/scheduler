import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { isValidTaxId } from './tax-id';
import { RegisterDto } from '../auth/dto/register.dto';

describe('isValidTaxId', () => {
  it('accepts valid CPF and CNPJ, masked or not', () => {
    for (const v of [
      '52998224725',
      '529.982.247-25',
      '11222333000181',
      '11.222.333/0001-81',
      '57.411.441/0001-01',
    ])
      expect(isValidTaxId(v)).toBe(true);
  });
  it('rejects wrong check digits, wrong length, repeated digits and junk', () => {
    for (const v of [
      '123',
      '',
      '52998224724',
      '11222333000182',
      '11111111111',
      '00000000000000',
      '5299822472a5',
      '529982247250',
    ])
      expect(isValidTaxId(v)).toBe(false);
  });
});

describe('RegisterDto organizationIdentifier', () => {
  const base = {
    firstName: 'A',
    lastName: 'B',
    email: 'a@b.test',
    password: '12345678',
    organizationName: 'X',
  };
  const errorsFor = async (organizationIdentifier?: string) =>
    (
      await validate(
        plainToInstance(RegisterDto, { ...base, organizationIdentifier }),
      )
    ).map((e) => e.property);

  it('rejects an invalid CPF/CNPJ', async () => {
    expect(await errorsFor('123')).toContain('organizationIdentifier');
  });
  it('accepts a valid one and keeps it optional', async () => {
    expect(await errorsFor('11.222.333/0001-81')).toEqual([]);
    expect(await errorsFor(undefined)).toEqual([]);
  });
});
