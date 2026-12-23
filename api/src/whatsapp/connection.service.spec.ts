import { randomBytes } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { instanceToPlain } from 'class-transformer';
import {
  registrationPin,
  WhatsappConnectionService,
} from './connection.service';
import { WhatsappConnection } from './entities/whatsapp-connection.entity';
import { TEMPLATE_DEFS } from './templates';
import { decryptToken } from './token-crypto';

const tokenKey = randomBytes(32).toString('base64');
const dto = {
  phoneNumberId: 'PN1',
  wabaId: 'W1',
  displayPhone: '+55 11 99999-0000',
  accessToken: 'EAAG-plain-token',
};

function setup(key: string | null = tokenKey) {
  let stored: WhatsappConnection | null = null;
  const repo = {
    findOne: jest.fn(async () => stored),
    create: jest.fn((x) => Object.assign(new WhatsappConnection(), x)),
    save: jest.fn(async (x) => (stored = x)),
    update: jest.fn(),
  };
  const orgs = { exists: jest.fn().mockResolvedValue(true) };
  const api = {
    createTemplate: jest.fn().mockResolvedValue({ id: 't', status: 'PENDING' }),
    getTemplates: jest.fn(),
    subscribeApp: jest.fn().mockResolvedValue(undefined),
    exchangeCode: jest.fn().mockResolvedValue('EAAG-business-token'),
    getPhone: jest.fn().mockResolvedValue({
      display_phone_number: '+55 31 97310-4849',
      is_on_biz_app: false,
    }),
    registerPhone: jest.fn().mockResolvedValue(undefined),
    grantedWabaIds: jest.fn().mockResolvedValue(['W9']),
    wabaPhones: jest.fn().mockResolvedValue([{ id: 'PN9' }]),
  };
  const config = {
    get: () => ({ tokenKey: key ?? undefined }),
  } as unknown as ConfigService;
  const svc = new WhatsappConnectionService(
    repo as never,
    orgs as never,
    api as never,
    config,
  );
  return { svc, repo, orgs, api, get: () => stored! };
}

describe('WhatsappConnectionService', () => {
  it('encrypts the token, never serializes it, and creates both templates', async () => {
    const { svc, api, get } = setup();
    const pub = await svc.connect('org1', dto);

    expect(get().accessTokenEnc).not.toContain(dto.accessToken);
    expect(decryptToken(get().accessTokenEnc, tokenKey)).toBe(dto.accessToken);
    expect(api.subscribeApp).toHaveBeenCalledWith('W1', expect.any(String));
    expect(api.createTemplate).toHaveBeenCalledTimes(TEMPLATE_DEFS.length);
    expect(api.createTemplate).toHaveBeenCalledWith(
      'W1',
      dto.accessToken,
      TEMPLATE_DEFS[0],
    );
    expect(api.createTemplate).toHaveBeenCalledWith(
      'W1',
      dto.accessToken,
      TEMPLATE_DEFS[1],
    );

    expect(JSON.stringify(pub)).not.toContain(dto.accessToken);
    expect(JSON.stringify(pub)).not.toContain('accessTokenEnc');
    expect(JSON.stringify(await svc.getPublic('org1'))).not.toContain('PN1');
    expect(instanceToPlain(get())).not.toHaveProperty('accessTokenEnc');
  });

  it('a failed template is ERROR but the connection stays active', async () => {
    const { svc, api, get } = setup();
    api.createTemplate
      .mockResolvedValueOnce({ id: 't1', status: 'PENDING' })
      .mockRejectedValueOnce(new Error('rate limited'));
    await svc.connect('org1', dto);
    expect(get().status).toBe('active');
    expect(get().templates.lembrete_consulta.status).toBe('PENDING');
    expect(get().templates.confirmacao_agendamento).toEqual({
      status: 'ERROR',
      reason: 'rate limited',
    });
  });

  it('reconnect: duplicate-name create errors are replaced by the real status', async () => {
    const { svc, api, get } = setup();
    api.createTemplate.mockRejectedValue(new Error('name already exists'));
    api.getTemplates.mockResolvedValue(
      TEMPLATE_DEFS.map((d) => ({
        name: d.name,
        status: 'APPROVED',
        id: d.name,
      })),
    );
    const pub = await svc.connect('org1', dto);
    expect(api.getTemplates).toHaveBeenCalledTimes(1);
    expect(get().templates.lembrete_consulta.status).toBe('APPROVED');
    expect(JSON.stringify(pub)).not.toContain('ERROR');
  });

  it('refreshTemplates updates statuses, isTemplateApproved follows, throttle holds', async () => {
    const { svc, api, get } = setup();
    await svc.connect('org1', dto);
    expect(await svc.isTemplateApproved('org1', 'lembrete_consulta')).toBe(
      false,
    );

    api.getTemplates.mockResolvedValue([
      { name: 'lembrete_consulta', status: 'APPROVED', id: 't1' },
      {
        name: 'confirmacao_agendamento',
        status: 'REJECTED',
        reason: 'INVALID_FORMAT',
      },
    ]);
    await svc.refreshTemplates('org1');
    expect(api.getTemplates).toHaveBeenCalledWith(
      'W1',
      dto.accessToken,
      TEMPLATE_DEFS.map((d) => d.name),
    );
    // templates added after the connect (deposit ones) are created on refresh
    const created = api.createTemplate.mock.calls.map(
      (c: [string, string, { name: string }]) => c[2].name,
    );
    expect(created).toEqual(
      expect.arrayContaining(['agendamento_link', 'sinal_cobranca']),
    );
    expect(get().templates.confirmacao_agendamento).toEqual({
      status: 'REJECTED',
      reason: 'INVALID_FORMAT',
    });
    expect(await svc.isTemplateApproved('org1', 'lembrete_consulta')).toBe(
      true,
    );
    expect(
      await svc.isTemplateApproved('org1', 'confirmacao_agendamento'),
    ).toBe(false);

    await svc.refreshTemplates('org1', 10 * 60_000); // just checked: skipped
    expect(api.getTemplates).toHaveBeenCalledTimes(1);
  });

  it('resolveByPhoneNumberId returns the decrypted token; unknown -> null', async () => {
    const { svc, repo } = setup();
    expect(await svc.resolveByPhoneNumberId('nope')).toBeNull();
    repo.findOne.mockResolvedValueOnce(null);
    await svc.connect('org1', dto);
    repo.findOne.mockClear();
    expect(await svc.resolveByPhoneNumberId('PN1')).toEqual({
      organizationId: 'org1',
      phoneNumberId: 'PN1',
      wabaId: 'W1',
      accessToken: dto.accessToken,
    });
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { phoneNumberId: 'PN1', status: 'active' },
    });
  });

  it('disconnect deactivates', async () => {
    const { svc, repo } = setup();
    await svc.disconnect('org1');
    expect(repo.update).toHaveBeenCalledWith(
      { organizationId: 'org1' },
      { status: 'disconnected' },
    );
  });

  it('throws only when used without the key', async () => {
    await expect(setup(null).svc.connect('org1', dto)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  describe('connectEmbedded', () => {
    const es = { code: 'CODE', phoneNumberId: 'PN1', wabaId: 'W1' };

    it('exchanges the code, registers the number and connects with the business token', async () => {
      const { svc, api, get } = setup();
      const pub = await svc.connectEmbedded('org1', es);
      expect(api.exchangeCode).toHaveBeenCalledWith('CODE');
      expect(api.registerPhone).toHaveBeenCalledWith(
        'PN1',
        'EAAG-business-token',
        registrationPin(tokenKey, 'PN1'),
      );
      expect(api.subscribeApp).toHaveBeenCalledWith(
        'W1',
        'EAAG-business-token',
      );
      expect(get().displayPhone).toBe('+55 31 97310-4849');
      expect(decryptToken(get().accessTokenEnc, tokenKey)).toBe(
        'EAAG-business-token',
      );
      expect(JSON.stringify(pub)).not.toContain('EAAG');
    });

    it('skips register for WhatsApp Business app numbers (coexistence)', async () => {
      const { svc, api } = setup();
      api.getPhone.mockResolvedValue({
        display_phone_number: '+55 31 1',
        is_on_biz_app: true,
      });
      await svc.connectEmbedded('org1', es);
      expect(api.registerPhone).not.toHaveBeenCalled();
    });

    it('still connects when register fails (number already registered)', async () => {
      const { svc, api, get } = setup();
      api.registerPhone.mockRejectedValue(new Error('already registered'));
      await svc.connectEmbedded('org1', es);
      expect(get().status).toBe('active');
    });

    it('without ids from the popup, finds the single number the token was granted', async () => {
      const { svc, api, get } = setup();
      await svc.connectEmbedded('org1', { code: 'CODE' });
      expect(api.wabaPhones).toHaveBeenCalledWith('W9', 'EAAG-business-token');
      expect(api.subscribeApp).toHaveBeenCalledWith(
        'W9',
        'EAAG-business-token',
      );
      expect(get().phoneNumberId).toBe('PN9');
    });

    it('refuses to guess when the token grants several numbers or none', async () => {
      const { svc, api } = setup();
      api.wabaPhones.mockResolvedValue([{ id: 'A' }, { id: 'B' }]);
      await expect(
        svc.connectEmbedded('org1', { code: 'CODE' }),
      ).rejects.toThrow('Mais de um número');
      api.wabaPhones.mockResolvedValue([]);
      await expect(
        svc.connectEmbedded('org1', { code: 'CODE' }),
      ).rejects.toThrow('Nenhum número');
    });

    it('fails before calling Meta when WhatsApp is not configured', async () => {
      const { svc, api } = setup(null);
      await expect(svc.connectEmbedded('org1', es)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(api.exchangeCode).not.toHaveBeenCalled();
    });
  });

  it('registrationPin is a stable 6-digit PIN per number', () => {
    const a = registrationPin(tokenKey, 'PN1');
    expect(a).toMatch(/^\d{6}$/);
    expect(registrationPin(tokenKey, 'PN1')).toBe(a);
    expect(registrationPin(tokenKey, 'PN2')).not.toBe(a);
  });
});
