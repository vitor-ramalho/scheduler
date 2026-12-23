// Ported from stock-control-financeiro cobranca-pure.spec.ts (pix parts), amounts in cents.
import {
  buildPixBrCode,
  crc16ccitt,
  isValidTxid,
  normalizePixText,
  txidFromId,
} from './pix-brcode';
import { normalizePixKey } from './pix-key';

// BCB-style static example. Only the CRC is derived here; equality with the official manual
// text is unconfirmed (carried over from the source project).
const PLAN_VECTOR =
  '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D';

describe('pix-brcode', () => {
  it('CRC16-CCITT-FALSE check value for "123456789" is 29B1', () => {
    expect(crc16ccitt('123456789')).toBe('29B1');
  });
  it('recomputed CRC of the plan payload is 1D3D and the builder reproduces it', () => {
    expect(crc16ccitt(PLAN_VECTOR.slice(0, -4))).toBe('1D3D');
    expect(
      buildPixBrCode({
        key: '123e4567-e12b-12d1-a456-426655440000',
        name: 'Fulano de Tal',
        city: 'BRASILIA',
        txid: '***',
      }),
    ).toBe(PLAN_VECTOR);
  });
  it('emits amount as 2 decimals from cents, valid CRC and TLV structure', () => {
    const code = buildPixBrCode({
      key: '11222333000181',
      name: 'OFICINA',
      city: 'PEDRO LEOPOLDO',
      amountCents: 123450,
      txid: 'abc123',
    });
    expect(code).toContain('54071234.50');
    expect(crc16ccitt(code.slice(0, -4))).toBe(code.slice(-4));
    let i = 0;
    while (i < code.length) i += 4 + Number(code.slice(i + 2, i + 4));
    expect(i).toBe(code.length);
  });
  it('small amounts keep their cents', () => {
    const code = buildPixBrCode({
      key: 'k',
      name: 'N',
      city: 'C',
      amountCents: 5,
      txid: 't',
    });
    expect(code).toContain('54040.05');
  });
  it('rejects bad amounts and oversize fields', () => {
    const base = { key: 'k', name: 'N', city: 'C', txid: 't' };
    for (const amountCents of [0, -1, NaN, Infinity, 1.5, 1e13])
      expect(() => buildPixBrCode({ ...base, amountCents })).toThrow();
    expect(() => buildPixBrCode({ ...base, name: 'x'.repeat(100) })).toThrow();
  });
  it('normalizePixText and txid', () => {
    expect(normalizePixText('Padaria São João Ltda ME', 25)).toBe(
      'PADARIA SAO JOAO LTDA ME',
    );
    expect(normalizePixText('São Gonçalo do Rio Abaixo', 15)).toBe(
      'SAO GONCALO DO',
    );
    const t = txidFromId('123e4567-e12b-12d1-a456-426655440000');
    expect(t).toHaveLength(25);
    expect(isValidTxid(t)).toBe(true);
    expect(isValidTxid('***')).toBe(true);
    expect(isValidTxid('a-b')).toBe(false);
  });
});

describe('pix-key', () => {
  it('validates each type', () => {
    expect(normalizePixKey('cpf', '529.982.247-25')).toBe('52998224725');
    expect(normalizePixKey('cpf', '111.111.111-11')).toBeNull();
    expect(normalizePixKey('cpf', '529.982.247-24')).toBeNull();
    expect(normalizePixKey('cnpj', '11.222.333/0001-81')).toBe(
      '11222333000181',
    );
    expect(normalizePixKey('cnpj', '11222333000182')).toBeNull();
    expect(normalizePixKey('email', ' Foo@Bar.com ')).toBe('foo@bar.com');
    expect(normalizePixKey('email', 'foo@bar')).toBeNull();
    expect(normalizePixKey('telefone', '+5537999998888')).toBe(
      '+5537999998888',
    );
    expect(normalizePixKey('telefone', '37999998888')).toBeNull();
    expect(normalizePixKey('evp', '123E4567-E12B-12D1-A456-426655440000')).toBe(
      '123e4567-e12b-12d1-a456-426655440000',
    );
    expect(normalizePixKey('evp', 'nope')).toBeNull();
  });
});
