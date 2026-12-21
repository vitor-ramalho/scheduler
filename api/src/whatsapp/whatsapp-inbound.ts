import { Injectable, Logger } from '@nestjs/common';

export interface InboundContext {
  organizationId: string;
  phoneNumberId: string;
  accessToken: string;
}

export interface InboundContact {
  waId: string;
  name?: string;
}

interface InboundBase {
  id: string;
  from: string;
  timestamp: string;
  // wamid this message replies to (template quick-reply / interactive reply)
  contextId?: string;
}

export type InboundMessage = InboundBase &
  (
    | { type: 'text'; body: string }
    // quick-reply button of a template
    | { type: 'button'; payload: string; text: string }
    | {
        type: 'interactive';
        kind: 'button_reply' | 'list_reply';
        replyId: string;
        title: string;
      }
    | { type: 'other'; rawType: string }
  );

export interface InboundStatus {
  id: string;
  status: string;
  timestamp?: string;
  recipient_id?: string;
  errors?: { code?: number; title?: string; message?: string }[];
}

// Returns true when the message was handled: later handlers are skipped.
export type MessageHandler = (
  ctx: InboundContext,
  message: InboundMessage,
  contact?: InboundContact,
) => Promise<boolean | void> | boolean | void;
export type StatusHandler = (
  ctx: InboundContext,
  status: InboundStatus,
) => Promise<void> | void;

// Reminder replies/statuses and the booking conversation plug in here.
// Message handlers run by ascending priority (ties: registration order).
export const PRIORITY_REMINDER_REPLY = 10;
export const PRIORITY_CONVERSATION = 50;

@Injectable()
export class WhatsappInbound {
  private readonly logger = new Logger(WhatsappInbound.name);
  private readonly messageHandlers: { priority: number; fn: MessageHandler }[] =
    [];
  private readonly statusHandlers: StatusHandler[] = [];

  registerMessageHandler(handler: MessageHandler, priority = 100) {
    this.messageHandlers.push({ priority, fn: handler });
    // stable sort keeps registration order on ties
    this.messageHandlers.sort((a, b) => a.priority - b.priority);
  }

  registerStatusHandler(handler: StatusHandler) {
    this.statusHandlers.push(handler);
  }

  async onMessage(
    ctx: InboundContext,
    message: InboundMessage,
    contact?: InboundContact,
  ) {
    for (const { fn } of this.messageHandlers) {
      try {
        if ((await fn(ctx, message, contact)) === true) return;
      } catch (err) {
        this.logger.error(`Message handler failed: ${String(err)}`);
      }
    }
  }

  async onStatus(ctx: InboundContext, status: InboundStatus) {
    // Meta accepts a send (HTTP 200) and reports delivery failures only here.
    if (status.status === 'failed') {
      const e = status.errors?.[0];
      this.logger.warn(
        `Delivery failed for ${status.id}: ${e?.code ?? ''} ${e?.title ?? ''} ${e?.message ?? ''}`,
      );
    }
    for (const h of this.statusHandlers) {
      try {
        await h(ctx, status);
      } catch (err) {
        this.logger.error(`Status handler failed: ${String(err)}`);
      }
    }
  }
}

interface RawMessage {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  context?: { id?: string };
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  interactive?: {
    type?: string;
    button_reply?: { id: string; title: string };
    list_reply?: { id: string; title: string };
  };
}

export function normalizeMessage(raw: RawMessage): InboundMessage {
  const base = {
    id: raw.id,
    from: raw.from,
    timestamp: raw.timestamp,
    ...(raw.context?.id && { contextId: raw.context.id }),
  };
  if (raw.type === 'text') {
    return { ...base, type: 'text', body: raw.text?.body ?? '' };
  }
  if (raw.type === 'button') {
    return {
      ...base,
      type: 'button',
      payload: raw.button?.payload ?? '',
      text: raw.button?.text ?? '',
    };
  }
  if (raw.type === 'interactive') {
    const i = raw.interactive;
    const reply = i?.button_reply ?? i?.list_reply;
    if (reply && (i?.type === 'button_reply' || i?.type === 'list_reply')) {
      return {
        ...base,
        type: 'interactive',
        kind: i.type,
        replyId: reply.id,
        title: reply.title,
      };
    }
  }
  return { ...base, type: 'other', rawType: raw.type };
}
