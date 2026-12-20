import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Logger,
  Post,
  Query,
  RawBodyRequest,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import type { WhatsappConfig } from '../config/whatsapp.config';
import { WhatsappConnectionService } from './connection.service';
import {
  InboundContact,
  InboundStatus,
  normalizeMessage,
  WhatsappInbound,
} from './whatsapp-inbound';

interface WebhookValue {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id: string; profile?: { name?: string } }[];
  messages?: Parameters<typeof normalizeMessage>[0][];
  statuses?: InboundStatus[];
}
interface WebhookPayload {
  entry?: { changes?: { field?: string; value?: WebhookValue }[] }[];
}

export function isValidSignature(
  raw: Buffer | undefined,
  header: string | undefined,
  secret: string | undefined,
): boolean {
  if (!raw || !header || !secret) return false;
  const expected = Buffer.from(
    'sha256=' + createHmac('sha256', secret).update(raw).digest('hex'),
  );
  const got = Buffer.from(header);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

// Public by design: authenticity comes from the Meta signature, not a JWT.
@ApiExcludeController()
@Controller('whatsapp/webhook')
export class WhatsappWebhookController {
  private readonly logger = new Logger(WhatsappWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly connections: WhatsappConnectionService,
    private readonly inbound: WhatsappInbound,
  ) {}

  private get cfg() {
    return this.config.get<WhatsappConfig>('whatsapp');
  }

  @Get()
  @Header('Content-Type', 'text/plain')
  verify(@Query() q: Record<string, string>) {
    const token = this.cfg?.verifyToken;
    if (
      q['hub.mode'] === 'subscribe' &&
      token &&
      q['hub.verify_token'] === token
    ) {
      return q['hub.challenge'];
    }
    throw new ForbiddenException();
  }

  @Post()
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Body() body: WebhookPayload,
  ) {
    const sig = req.headers['x-hub-signature-256'] as string | undefined;
    if (!isValidSignature(req.rawBody, sig, this.cfg?.appSecret)) {
      throw new UnauthorizedException();
    }
    try {
      await this.process(body);
    } catch (err) {
      // Always 200 once the signature is valid, so Meta does not retry forever.
      this.logger.error(`Webhook processing failed: ${String(err)}`);
    }
    return { ok: true };
  }

  private async process(body: WebhookPayload) {
    for (const entry of body?.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;
        if (change.field !== 'messages' || !value || !phoneNumberId) continue;

        const conn =
          await this.connections.resolveByPhoneNumberId(phoneNumberId);
        if (!conn) {
          this.logger.debug(
            `Ignoring unknown phone_number_id ${phoneNumberId}`,
          );
          continue;
        }
        const ctx = {
          organizationId: conn.organizationId,
          phoneNumberId: conn.phoneNumberId,
          accessToken: conn.accessToken,
        };
        for (const m of value.messages ?? []) {
          const c = value.contacts?.find((x) => x.wa_id === m.from);
          const contact: InboundContact | undefined = c && {
            waId: c.wa_id,
            name: c.profile?.name,
          };
          await this.inbound.onMessage(ctx, normalizeMessage(m), contact);
        }
        for (const s of value.statuses ?? []) {
          await this.inbound.onStatus(ctx, s);
        }
      }
    }
  }
}
