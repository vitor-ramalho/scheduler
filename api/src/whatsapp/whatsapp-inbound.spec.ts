import { normalizeMessage, WhatsappInbound } from './whatsapp-inbound';

const ctx = { organizationId: 'o', phoneNumberId: 'p', accessToken: 't' };
const msg = normalizeMessage({
  id: 'm1',
  from: '5511',
  timestamp: '1',
  type: 'text',
  text: { body: 'oi' },
});

describe('normalizeMessage', () => {
  it('keeps context.id as contextId', () => {
    const m = normalizeMessage({
      id: 'm1',
      from: '5511',
      timestamp: '1',
      type: 'button',
      context: { id: 'wamid.X' },
      button: { payload: 'Confirmar', text: 'Confirmar' },
    });
    expect(m.contextId).toBe('wamid.X');
    expect(msg.contextId).toBeUndefined();
  });
});

describe('WhatsappInbound', () => {
  it('stops at the first handler that returns true', async () => {
    const inbound = new WhatsappInbound();
    const first = jest.fn().mockResolvedValue(true);
    const second = jest.fn();
    inbound.registerMessageHandler(first);
    inbound.registerMessageHandler(second);
    await inbound.onMessage(ctx, msg);
    expect(first).toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it('continues on false/void and after a handler throws', async () => {
    const inbound = new WhatsappInbound();
    const last = jest.fn();
    inbound.registerMessageHandler(() => false);
    inbound.registerMessageHandler(() => {
      throw new Error('boom');
    });
    inbound.registerMessageHandler(last);
    await inbound.onMessage(ctx, msg);
    expect(last).toHaveBeenCalled();
  });
});
