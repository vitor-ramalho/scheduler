import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { TEMPLATE_DEFS } from './templates';
import { WhatsappApiClient, WhatsappApiError } from './whatsapp-api.client';

jest.mock('axios');
const post = axios.post as jest.Mock;
const get = axios.get as jest.Mock;

const auth = { phoneNumberId: '111', accessToken: 'TOKEN-SECRET' };
const headers = { Authorization: 'Bearer TOKEN-SECRET' };
const base = 'https://graph.test/v99.0';

describe('WhatsappApiClient', () => {
  const client = new WhatsappApiClient({
    get: () => ({ graphUrl: 'https://graph.test', graphVersion: 'v99.0' }),
  } as unknown as ConfigService);

  beforeEach(() => {
    jest.resetAllMocks();
    post.mockResolvedValue({ data: { messages: [{ id: 'wamid.1' }] } });
  });

  it('sendText', async () => {
    await expect(client.sendText(auth, '5511', 'oi')).resolves.toBe('wamid.1');
    expect(post).toHaveBeenCalledWith(
      `${base}/111/messages`,
      {
        messaging_product: 'whatsapp',
        to: '5511',
        type: 'text',
        text: { body: 'oi' },
      },
      { headers, timeout: 10_000 },
    );
  });

  it('sendButtons builds a reply-button interactive', async () => {
    await client.sendButtons(auth, '5511', 'Escolha', [
      { id: 'a', title: 'Sim' },
    ]);
    expect(post.mock.calls[0][1]).toEqual({
      messaging_product: 'whatsapp',
      to: '5511',
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: 'Escolha' },
        action: {
          buttons: [{ type: 'reply', reply: { id: 'a', title: 'Sim' } }],
        },
      },
    });
  });

  it('sendList builds a list interactive', async () => {
    await client.sendList(
      auth,
      '5511',
      'Dias',
      'Ver dias',
      [{ id: 'd1', title: 'Seg 10/12', description: 'livre' }],
      'Dias livres',
    );
    expect(post.mock.calls[0][1].interactive).toEqual({
      type: 'list',
      body: { text: 'Dias' },
      action: {
        button: 'Ver dias',
        sections: [
          {
            title: 'Dias livres',
            rows: [{ id: 'd1', title: 'Seg 10/12', description: 'livre' }],
          },
        ],
      },
    });
  });

  it('sendTemplate', async () => {
    await client.sendTemplate(auth, '5511', 'lembrete_consulta', 'pt_BR', [
      'Ana',
      'x',
    ]);
    expect(post.mock.calls[0][1]).toEqual({
      messaging_product: 'whatsapp',
      to: '5511',
      type: 'template',
      template: {
        name: 'lembrete_consulta',
        language: { code: 'pt_BR' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Ana' },
              { type: 'text', text: 'x' },
            ],
          },
        ],
      },
    });
  });

  it('markRead', async () => {
    post.mockResolvedValue({ data: { success: true } });
    await client.markRead(auth, 'wamid.9');
    expect(post.mock.calls[0][1]).toEqual({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.9',
    });
  });

  it('throws on limit violations instead of truncating', () => {
    const b = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `${i}`, title: 't' }));
    expect(() => client.sendButtons(auth, '1', 'b', b(4))).toThrow(RangeError);
    expect(() =>
      client.sendButtons(auth, '1', 'b', [{ id: 'a', title: 'x'.repeat(21) }]),
    ).toThrow(RangeError);
    expect(() => client.sendList(auth, '1', 'b', 'btn', b(11))).toThrow(
      RangeError,
    );
    expect(() =>
      client.sendList(auth, '1', 'b', 'btn', [
        { id: 'a', title: 'x'.repeat(25) },
      ]),
    ).toThrow(RangeError);
    expect(() =>
      client.sendList(auth, '1', 'b', 'btn', [
        { id: 'a', title: 't', description: 'x'.repeat(73) },
      ]),
    ).toThrow(RangeError);
    expect(post).not.toHaveBeenCalled();
  });

  it('createTemplate posts the Meta template shape', async () => {
    post.mockResolvedValue({ data: { id: 't1', status: 'PENDING' } });
    const def = TEMPLATE_DEFS[0];
    await expect(
      client.createTemplate('W1', 'TOKEN-SECRET', def),
    ).resolves.toEqual({ id: 't1', status: 'PENDING' });
    expect(post).toHaveBeenCalledWith(
      `${base}/W1/message_templates`,
      {
        name: 'lembrete_consulta',
        language: 'pt_BR',
        category: 'UTILITY',
        components: [
          {
            type: 'BODY',
            text: def.body,
            example: { body_text: [def.example] },
          },
          { type: 'FOOTER', text: def.footer },
          {
            type: 'BUTTONS',
            buttons: [
              { type: 'QUICK_REPLY', text: 'Confirmar' },
              { type: 'QUICK_REPLY', text: 'Não poderei ir' },
            ],
          },
        ],
      },
      { headers, timeout: 10_000 },
    );
  });

  it('getTemplates keeps exact name matches only', async () => {
    get.mockResolvedValue({
      data: {
        data: [
          { id: '1', name: 'lembrete_consulta', status: 'APPROVED' },
          { id: '2', name: 'lembrete_consulta_v2', status: 'PENDING' },
        ],
      },
    });
    const r = await client.getTemplates('W1', 'TOKEN-SECRET', [
      'lembrete_consulta',
    ]);
    expect(r).toEqual([
      { name: 'lembrete_consulta', status: 'APPROVED', id: '1' },
    ]);
    expect(get).toHaveBeenCalledWith(`${base}/W1/message_templates`, {
      headers,
      timeout: 10_000,
      params: {
        name: 'lembrete_consulta',
        fields: 'name,status,id,rejected_reason',
      },
    });
  });

  it('maps a Graph error to WhatsappApiError without the token', async () => {
    post.mockRejectedValue({
      message: 'Request failed with TOKEN-SECRET',
      response: {
        status: 400,
        data: { error: { message: 'Invalid TOKEN-SECRET param', code: 100 } },
      },
    });
    const err = await client.sendText(auth, '1', 'x').catch((e) => e);
    expect(err).toBeInstanceOf(WhatsappApiError);
    expect(err.code).toBe(100);
    expect(err.httpStatus).toBe(400);
    expect(err.message).toContain('Invalid');
    expect(err.message).not.toContain('TOKEN-SECRET');
  });
});
