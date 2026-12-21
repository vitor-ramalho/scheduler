import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ClientDto, UpdateClientDto } from './client.dto';

const base = { name: 'Ana', phone: '31973104849', email: 'ana@example.com' };
const errorsFor = async (
  cls: typeof ClientDto | typeof UpdateClientDto,
  body: object,
) => (await validate(plainToInstance(cls, body))).map((e) => e.property);

describe('ClientDto identifier (CPF) is optional', () => {
  it.each([undefined, null, ''])('accepts %p', async (identifier) => {
    expect(await errorsFor(ClientDto, { ...base, identifier })).toEqual([]);
  });

  it('accepts 11 digits and rejects anything else', async () => {
    expect(
      await errorsFor(ClientDto, { ...base, identifier: '12345678901' }),
    ).toEqual([]);
    expect(await errorsFor(ClientDto, { ...base, identifier: '123' })).toEqual([
      'identifier',
    ]);
  });

  it('update accepts an empty CPF (clearing it)', async () => {
    expect(await errorsFor(UpdateClientDto, { identifier: '' })).toEqual([]);
  });
});
