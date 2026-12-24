import { ExecutionContext, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InternalTokenGuard } from './internal-token.guard';

const TOKEN = 'a'.repeat(64);

function run(env: string | undefined, headers: Record<string, string>) {
  const config = { get: () => env } as unknown as ConfigService;
  const req: { headers: Record<string, string>; adminActor?: string } = {
    headers,
  };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
  try {
    return { ok: new InternalTokenGuard(config).canActivate(ctx), req };
  } catch (e) {
    const err = e as HttpException;
    const body = err.getResponse() as { code: string };
    return { status: err.getStatus(), code: body.code, req };
  }
}

const good = {
  authorization: `Bearer ${TOKEN}`,
  'x-admin-actor': 'ana@softv.cloud',
};

describe('InternalTokenGuard', () => {
  it('lets a valid token + actor through and keeps the actor', () => {
    const r = run(TOKEN, good);
    expect(r.ok).toBe(true);
    expect(r.req.adminActor).toBe('ana@softv.cloud');
  });

  it.each([undefined, ''])('env %p → 503 even with headers', (env) => {
    expect(run(env, good)).toMatchObject({
      status: 503,
      code: 'INTERNAL_API_DISABLED',
    });
  });

  it.each([
    ['no header', {}],
    ['wrong token', { authorization: `Bearer ${'b'.repeat(64)}` }],
    ['shorter token', { authorization: `Bearer ${TOKEN.slice(1)}` }],
    ['longer token', { authorization: `Bearer ${TOKEN}x` }],
    ['no Bearer scheme', { authorization: TOKEN }],
    ['empty bearer', { authorization: 'Bearer ' }],
  ])('%s → 401', (_label, auth: Record<string, string>) => {
    expect(
      run(TOKEN, { ...auth, 'x-admin-actor': 'ana@softv.cloud' }),
    ).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
  });

  it.each([
    ['missing', undefined],
    ['not an email', 'ana'],
  ])('actor %s → 400', (_label, actor) => {
    const headers: Record<string, string> = {
      authorization: good.authorization,
    };
    if (actor !== undefined) headers['x-admin-actor'] = actor;
    expect(run(TOKEN, headers)).toMatchObject({
      status: 400,
      code: 'ADMIN_ACTOR_REQUIRED',
    });
  });
});
