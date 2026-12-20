// Boots Nest with rawBody (no DB): the HMAC is computed over the real request bytes.
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import * as request from 'supertest';
import { WhatsappConnectionService } from '../src/whatsapp/connection.service';
import { WhatsappWebhookController } from '../src/whatsapp/webhook.controller';
import { WhatsappInbound } from '../src/whatsapp/whatsapp-inbound';

const SECRET = 'app-secret';
const VERIFY = 'verify-me';

const payload = (phoneNumberId: string) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      changes: [
        {
          field: 'messages',
          value: {
            metadata: { phone_number_id: phoneNumberId },
            contacts: [{ wa_id: '5511999990000', profile: { name: 'Ana' } }],
            messages: [
              {
                from: '5511999990000',
                id: 'wamid.1',
                timestamp: '1',
                type: 'interactive',
                interactive: {
                  type: 'list_reply',
                  list_reply: { id: 'svc:1', title: 'Consulta' },
                },
              },
            ],
            statuses: [{ id: 'wamid.0', status: 'delivered' }],
          },
        },
      ],
    },
  ],
});

const sign = (raw: string) =>
  'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex');

describe('WhatsApp webhook (e2e)', () => {
  let app: INestApplication;
  const inbound = { onMessage: jest.fn(), onStatus: jest.fn() };
  const connections = {
    resolveByPhoneNumberId: jest.fn(async (id: string) =>
      id === 'PN1'
        ? {
            organizationId: 'org1',
            phoneNumberId: 'PN1',
            wabaId: 'W',
            accessToken: 'tok',
          }
        : null,
    ),
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [WhatsappWebhookController],
      providers: [
        { provide: WhatsappInbound, useValue: inbound },
        { provide: WhatsappConnectionService, useValue: connections },
        {
          provide: ConfigService,
          useValue: { get: () => ({ appSecret: SECRET, verifyToken: VERIFY }) },
        },
      ],
    }).compile();
    app = mod.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  const post = (raw: string, sig?: string) => {
    const r = request(app.getHttpServer())
      .post('/api/whatsapp/webhook')
      .set('Content-Type', 'application/json');
    if (sig) r.set('X-Hub-Signature-256', sig);
    return r.send(raw);
  };

  it('bad or missing signature -> 401, nothing processed', async () => {
    const raw = JSON.stringify(payload('PN1'));
    await post(raw, 'sha256=deadbeef').expect(401);
    await post(raw).expect(401);
    expect(inbound.onMessage).not.toHaveBeenCalled();
    expect(inbound.onStatus).not.toHaveBeenCalled();
  });

  it('valid signature + known phone_number_id -> handlers get the right org', async () => {
    // pretty-printed on purpose: parsed-then-restringified bytes would differ
    const raw = JSON.stringify(payload('PN1'), null, 2);
    await post(raw, sign(raw)).expect(200);
    expect(inbound.onMessage).toHaveBeenCalledWith(
      { organizationId: 'org1', phoneNumberId: 'PN1', accessToken: 'tok' },
      expect.objectContaining({
        type: 'interactive',
        kind: 'list_reply',
        replyId: 'svc:1',
        title: 'Consulta',
      }),
      { waId: '5511999990000', name: 'Ana' },
    );
    expect(inbound.onStatus).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org1' }),
      { id: 'wamid.0', status: 'delivered' },
    );
  });

  it('unknown phone_number_id -> 200, nothing processed', async () => {
    const raw = JSON.stringify(payload('OTHER'));
    await post(raw, sign(raw)).expect(200);
    expect(inbound.onMessage).not.toHaveBeenCalled();
    expect(inbound.onStatus).not.toHaveBeenCalled();
  });

  it('still 200 when processing throws', async () => {
    connections.resolveByPhoneNumberId.mockRejectedValueOnce(
      new Error('db down'),
    );
    const raw = JSON.stringify(payload('PN1'));
    await post(raw, sign(raw)).expect(200);
  });

  it('GET verify: happy path and wrong token', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/whatsapp/webhook')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': VERIFY,
        'hub.challenge': '12345',
      })
      .expect(200);
    expect(res.text).toBe('12345');
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    await request(app.getHttpServer())
      .get('/api/whatsapp/webhook')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'nope',
        'hub.challenge': '1',
      })
      .expect(403);
  });
});
