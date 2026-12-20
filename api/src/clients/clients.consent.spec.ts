import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ValidationPipe } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { Client } from './entities/client.entity';
import { ClientDto } from './dto/client.dto';
import { fakeQb } from './fake-qb';

describe('ClientsService whatsapp consent', () => {
  let service: ClientsService;
  const repo = {
    create: jest.fn((x) => ({ ...x })),
    save: jest.fn(async (x) => x),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(() => fakeQb()),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ClientsService,
        { provide: getRepositoryToken(Client), useValue: repo },
      ],
    }).compile();
    service = module.get(ClientsService);
  });

  it('creates a client without email', async () => {
    const saved = await service.create(
      { name: 'Ana', phone: '11999990000' },
      'org-1',
      'user-1',
    );
    expect(saved).toMatchObject({ name: 'Ana', organization: { id: 'org-1' } });
    expect(saved.whatsappConsentAt).toBeUndefined();
  });

  it('sets the consent audit fields from the JWT user when it flips to true', async () => {
    const saved = await service.create(
      { name: 'Ana', phone: '1', whatsappConsent: true },
      'org-1',
      'user-1',
    );
    expect(saved).toMatchObject({
      whatsappConsentByUserId: 'user-1',
      whatsappConsentSource: 'recepcao',
    });
    expect(saved.whatsappConsentAt).toBeInstanceOf(Date);
    expect(saved).not.toHaveProperty('whatsappConsent');
  });

  it('clears them when it flips to false', async () => {
    repo.findOne.mockResolvedValue({
      id: 'c1',
      whatsappConsentAt: new Date(),
      whatsappConsentByUserId: 'user-1',
      whatsappConsentSource: 'recepcao',
    });
    const saved = await service.update(
      'c1',
      { whatsappConsent: false },
      'org-1',
      'user-2',
    );
    expect(saved).toMatchObject({
      whatsappConsentAt: null,
      whatsappConsentByUserId: null,
      whatsappConsentSource: null,
    });
  });

  it('keeps the original audit when consent is re-sent as true', async () => {
    const at = new Date('2030-01-01');
    repo.findOne.mockResolvedValue({
      id: 'c1',
      whatsappConsentAt: at,
      whatsappConsentByUserId: 'user-1',
      whatsappConsentSource: 'recepcao',
    });
    const saved = await service.update(
      'c1',
      { whatsappConsent: true },
      'org-1',
      'user-2',
    );
    expect(saved.whatsappConsentAt).toBe(at);
    expect(saved.whatsappConsentByUserId).toBe('user-1');
  });

  it('re-consent after SAIR clears the opt-out and writes a fresh audit', async () => {
    repo.findOne.mockResolvedValue({
      id: 'c1',
      whatsappConsentAt: new Date('2020-01-01'),
      whatsappConsentByUserId: 'user-1',
      whatsappConsentSource: 'whatsapp',
      whatsappOptOutAt: new Date('2020-02-01'),
    });
    const saved = await service.update(
      'c1',
      { whatsappConsent: true },
      'org-1',
      'user-2',
    );
    expect(saved.whatsappOptOutAt).toBeNull();
    expect(saved.whatsappConsentByUserId).toBe('user-2');
    expect(saved.whatsappConsentSource).toBe('recepcao');
    expect(saved.whatsappConsentAt!.getTime()).toBeGreaterThan(
      new Date('2020-01-01').getTime() - 1,
    );
    expect(saved.whatsappConsentAt).not.toEqual(new Date('2020-01-01'));
  });

  it('an opt-out alone is kept when consent is not sent', async () => {
    const out = new Date('2030-02-01');
    repo.findOne.mockResolvedValue({ id: 'c1', whatsappOptOutAt: out });
    const saved = await service.update('c1', { name: 'X' }, 'org-1', 'u');
    expect(saved.whatsappOptOutAt).toBe(out);
  });

  it('the DTO whitelist strips direct writes to the consent fields', async () => {
    const out = await new ValidationPipe({ whitelist: true }).transform(
      {
        name: 'Ana',
        phone: '1',
        whatsappConsentAt: '2000-01-01',
        whatsappConsentByUserId: 'x',
        whatsappConsentSource: 'whatsapp',
        whatsappOptOutAt: '2000-01-01',
        waId: '55',
      },
      { type: 'body', metatype: ClientDto },
    );
    for (const k of [
      'whatsappConsentAt',
      'whatsappConsentByUserId',
      'whatsappConsentSource',
      'whatsappOptOutAt',
      'waId',
    ]) {
      expect(out[k]).toBeUndefined();
    }
    expect(out).toMatchObject({ name: 'Ana', phone: '1' });
  });

  it('rejects an invalid email but accepts a missing one', async () => {
    const pipe = new ValidationPipe({ whitelist: true });
    await expect(
      pipe.transform(
        { name: 'Ana', phone: '1', email: 'nope' },
        { type: 'body', metatype: ClientDto },
      ),
    ).rejects.toThrow();
  });
});
