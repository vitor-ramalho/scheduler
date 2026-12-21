import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { WhatsappConfig } from '../config/whatsapp.config';
import { TemplateDef } from './templates';

export interface WhatsappAuth {
  phoneNumberId: string;
  accessToken: string;
}

export interface TemplateInfo {
  name: string;
  status: string;
  id?: string;
  reason?: string;
}

export class WhatsappApiError extends Error {
  constructor(
    message: string,
    readonly code?: number,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'WhatsappApiError';
  }
}

function limit(label: string, value: string, max: number) {
  if (value.length > max) {
    throw new RangeError(`${label} exceeds ${max} chars: "${value}"`);
  }
}

@Injectable()
export class WhatsappApiClient {
  constructor(private readonly config: ConfigService) {}

  private url(path: string): string {
    const c = this.config.get<WhatsappConfig>('whatsapp');
    return `${c?.graphUrl ?? 'https://graph.facebook.com'}/${c?.graphVersion ?? 'v21.0'}/${path}`;
  }

  // Graph errors become WhatsappApiError; the token is never part of the message.
  private async call<T>(
    method: 'post' | 'get',
    path: string,
    token: string,
    data?: unknown,
  ): Promise<T> {
    const headers = { Authorization: `Bearer ${token}` };
    // Callers hold a conversation row lock and the webhook waits on us: never hang.
    const timeout = 10_000;
    try {
      const res =
        method === 'post'
          ? await axios.post<T>(this.url(path), data, { headers, timeout })
          : await axios.get<T>(this.url(path), {
              headers,
              timeout,
              params: data as Record<string, string>,
            });
      return res.data;
    } catch (err) {
      const e = err as {
        message?: string;
        response?: {
          status?: number;
          data?: {
            error?: {
              message?: string;
              code?: number;
              error_user_msg?: string;
            };
          };
        };
      };
      const meta = e.response?.data?.error;
      // Meta's `message` is often just "Invalid parameter"; the real reason is in error_user_msg.
      const text = [meta?.message, meta?.error_user_msg]
        .filter(Boolean)
        .join(': ');
      const msg = (text || e.message || 'Graph API error').split(token);
      throw new WhatsappApiError(
        msg.join('***'),
        meta?.code,
        e.response?.status,
      );
    }
  }

  private async send(
    auth: WhatsappAuth,
    to: string,
    payload: Record<string, unknown>,
  ): Promise<string> {
    const res = await this.call<{ messages?: { id: string }[] }>(
      'post',
      `${auth.phoneNumberId}/messages`,
      auth.accessToken,
      { messaging_product: 'whatsapp', to, ...payload },
    );
    return res.messages?.[0]?.id ?? '';
  }

  sendText(auth: WhatsappAuth, to: string, body: string) {
    return this.send(auth, to, { type: 'text', text: { body } });
  }

  sendButtons(
    auth: WhatsappAuth,
    to: string,
    body: string,
    buttons: { id: string; title: string }[],
  ) {
    if (buttons.length < 1 || buttons.length > 3) {
      throw new RangeError('Reply buttons: 1 to 3 allowed');
    }
    buttons.forEach((b) => limit('Button title', b.title, 20));
    return this.send(auth, to, {
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: body },
        action: {
          buttons: buttons.map((b) => ({
            type: 'reply',
            reply: { id: b.id, title: b.title },
          })),
        },
      },
    });
  }

  sendList(
    auth: WhatsappAuth,
    to: string,
    body: string,
    buttonLabel: string,
    rows: { id: string; title: string; description?: string }[],
    sectionTitle?: string,
  ) {
    if (rows.length < 1 || rows.length > 10) {
      throw new RangeError('List: 1 to 10 rows allowed, paginate');
    }
    limit('List button label', buttonLabel, 20);
    rows.forEach((r) => {
      limit('Row title', r.title, 24);
      if (r.description) limit('Row description', r.description, 72);
    });
    return this.send(auth, to, {
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: body },
        action: {
          button: buttonLabel,
          sections: [{ ...(sectionTitle && { title: sectionTitle }), rows }],
        },
      },
    });
  }

  sendTemplate(
    auth: WhatsappAuth,
    to: string,
    name: string,
    lang: string,
    bodyParams: string[],
  ) {
    return this.send(auth, to, {
      type: 'template',
      template: {
        name,
        language: { code: lang },
        components: bodyParams.length
          ? [
              {
                type: 'body',
                parameters: bodyParams.map((text) => ({ type: 'text', text })),
              },
            ]
          : [],
      },
    });
  }

  async markRead(auth: WhatsappAuth, messageId: string): Promise<void> {
    await this.call(
      'post',
      `${auth.phoneNumberId}/messages`,
      auth.accessToken,
      {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
      },
    );
  }

  async createTemplate(
    wabaId: string,
    accessToken: string,
    def: TemplateDef,
  ): Promise<{ id?: string; status: string }> {
    const components: Record<string, unknown>[] = [
      {
        type: 'BODY',
        text: def.body,
        example: { body_text: [def.example] },
      },
      { type: 'FOOTER', text: def.footer },
    ];
    if (def.buttons.length) {
      components.push({
        type: 'BUTTONS',
        buttons: def.buttons.map((text) => ({ type: 'QUICK_REPLY', text })),
      });
    }
    const res = await this.call<{ id?: string; status?: string }>(
      'post',
      `${wabaId}/message_templates`,
      accessToken,
      {
        name: def.name,
        language: def.language,
        category: def.category,
        components,
      },
    );
    return { id: res.id, status: res.status ?? 'PENDING' };
  }

  // Embedded Signup: the popup's code (valid ~5 min) becomes the clinic's business token.
  async exchangeCode(code: string): Promise<string> {
    const c = this.config.get<WhatsappConfig>('whatsapp');
    if (!c?.appId || !c.appSecret) {
      throw new WhatsappApiError('META_APP_ID/META_APP_SECRET missing');
    }
    try {
      const res = await axios.get<{ access_token?: string }>(
        this.url('oauth/access_token'),
        {
          params: { client_id: c.appId, client_secret: c.appSecret, code },
          timeout: 10_000,
        },
      );
      if (!res.data.access_token) throw new Error('no access_token');
      return res.data.access_token;
    } catch (err) {
      const e = err as {
        response?: {
          status?: number;
          data?: { error?: { message?: string; code?: number } };
        };
      };
      const meta = e.response?.data?.error;
      // Never echo the request: its URL carries the app secret.
      throw new WhatsappApiError(
        `Code exchange failed: ${meta?.message ?? 'Graph API error'}`,
        meta?.code,
        e.response?.status,
      );
    }
  }

  /** WABA ids a business token was granted (Embedded Signup), from debug_token's granular scopes. */
  async grantedWabaIds(accessToken: string): Promise<string[]> {
    const c = this.config.get<WhatsappConfig>('whatsapp');
    try {
      const res = await axios.get<{
        data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] };
      }>(this.url('debug_token'), {
        params: {
          input_token: accessToken,
          access_token: `${c?.appId}|${c?.appSecret}`,
        },
        timeout: 10_000,
      });
      const scopes = res.data.data?.granular_scopes ?? [];
      const ids = scopes
        .filter((x) => x.scope.startsWith('whatsapp_business'))
        .flatMap((x) => x.target_ids ?? []);
      return [...new Set(ids)];
    } catch (err) {
      const e = err as {
        response?: {
          status?: number;
          data?: { error?: { message?: string; code?: number } };
        };
      };
      // Never echo the request: its params carry the app secret and the token.
      throw new WhatsappApiError(
        `Token inspection failed: ${e.response?.data?.error?.message ?? 'Graph API error'}`,
        e.response?.data?.error?.code,
        e.response?.status,
      );
    }
  }

  async wabaPhones(wabaId: string, accessToken: string) {
    const res = await this.call<{
      data?: { id: string; display_phone_number?: string }[];
    }>('get', `${wabaId}/phone_numbers`, accessToken, {
      fields: 'id,display_phone_number',
    });
    return res.data ?? [];
  }

  getPhone(phoneNumberId: string, accessToken: string) {
    return this.call<{
      display_phone_number?: string;
      is_on_biz_app?: boolean;
    }>('get', phoneNumberId, accessToken, {
      fields: 'display_phone_number,is_on_biz_app',
    });
  }

  async registerPhone(phoneNumberId: string, accessToken: string, pin: string) {
    await this.call('post', `${phoneNumberId}/register`, accessToken, {
      messaging_product: 'whatsapp',
      pin,
    });
  }

  // Without this Meta never forwards inbound messages of this WABA to our webhook.
  async subscribeApp(wabaId: string, accessToken: string) {
    await this.call('post', `${wabaId}/subscribed_apps`, accessToken);
  }

  async getTemplates(
    wabaId: string,
    accessToken: string,
    names: string[],
  ): Promise<TemplateInfo[]> {
    const found: TemplateInfo[] = [];
    for (const name of names) {
      const res = await this.call<{
        data?: {
          id: string;
          name: string;
          status: string;
          rejected_reason?: string;
        }[];
      }>('get', `${wabaId}/message_templates`, accessToken, {
        name,
        fields: 'name,status,id,rejected_reason',
      });
      // Meta's name filter is a substring match.
      for (const t of res.data ?? []) {
        if (t.name !== name) continue;
        found.push({
          name: t.name,
          status: t.status,
          id: t.id,
          ...(t.rejected_reason &&
            t.rejected_reason !== 'NONE' && { reason: t.rejected_reason }),
        });
      }
    }
    return found;
  }
}
