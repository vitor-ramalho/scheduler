import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';
import { createHash, timingSafeEqual } from 'crypto';
import { adminError } from './admin-error';

export interface InternalAdminRequest {
  headers: Record<string, string | string[] | undefined>;
  adminActor?: string;
}

// Hashing first gives equal-length buffers, so neither the content nor the length of the token leaks.
const digest = (s: string) => createHash('sha256').update(s).digest();

@Injectable()
export class InternalTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<InternalAdminRequest>();
    // Read per request: an absent/empty secret closes every internal route, never opens it.
    const expected = this.config.get<string>('ADMIN_INTERNAL_TOKEN');
    if (!expected) {
      throw adminError(
        503,
        'INTERNAL_API_DISABLED',
        'API interna de admin desativada.',
      );
    }
    const auth = req.headers.authorization;
    const given =
      typeof auth === 'string' && auth.startsWith('Bearer ')
        ? auth.slice(7)
        : '';
    if (!given || !timingSafeEqual(digest(given), digest(expected))) {
      throw adminError(401, 'UNAUTHORIZED', 'Token interno inválido.');
    }
    const actor = req.headers['x-admin-actor'];
    if (typeof actor !== 'string' || !isEmail(actor) || actor.length > 254) {
      throw adminError(
        400,
        'ADMIN_ACTOR_REQUIRED',
        'Header X-Admin-Actor (e-mail do admin) é obrigatório.',
      );
    }
    req.adminActor = actor;
    return true;
  }
}
