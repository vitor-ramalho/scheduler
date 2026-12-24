// Real Postgres (DATABASE_URL). Skips when unreachable; cleans up its own orgs.
// Internal admin API (/api/internal/admin/v1) over HTTP with the real AppModule.
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'crypto';
import { config } from 'dotenv';
import { join } from 'path';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { AuditLog } from '../src/common/audit/audit-log.entity';
import { DatabaseExceptionFilter } from '../src/common/filters/database-exception.filter';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { User } from '../src/users/entities/user.entity';

config();

const TOKEN = randomBytes(32).toString('hex');
const BASE = '/api/internal/admin/v1';
const ACTOR = 'qa@softv.cloud';

interface Summary {
  id: string;
  slug: string;
  status: string;
  document: string | null;
}
interface Page {
  items: Summary[];
  total: number;
}
const code = (r: request.Response) =>
  (r.body as { error: { code: string } }).error.code;
const page = (r: request.Response) => r.body as Page;
const idsOf = (r: request.Response) => page(r).items.map((i) => i.id);

describe('internal admin API (real Postgres)', () => {
  let ds: DataSource | null = null;
  let app: NestExpressApplication;
  const orgIds: string[] = [];
  const tag = `ia${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  const ids: Record<'pending' | 'active' | 'suspended', string> = {
    pending: '',
    active: '',
    suspended: '',
  };

  beforeAll(async () => {
    try {
      const candidate = new DataSource({
        type: 'postgres',
        url: process.env.DATABASE_URL,
        entities: [join(__dirname, '..', 'src', '**', '*.entity.ts')],
        synchronize: false,
        connectTimeoutMS: 3000,
      });
      await candidate.initialize();
      ds = candidate;
    } catch {
      console.warn('Postgres unreachable: skipping internal admin tests');
      return;
    }
    process.env.ADMIN_INTERNAL_TOKEN = TOKEN;
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({})
      .compile();
    app = mod.createNestApplication<NestExpressApplication>();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    app.useGlobalFilters(new DatabaseExceptionFilter());
    await app.init();

    const repo = ds.getRepository(Organization);
    const mk = async (suffix: string, enabled: boolean) => {
      const o = await repo.save(
        repo.create({
          name: `${tag} ${suffix}`,
          slug: `${tag}-${suffix}`,
          identifier: suffix === 'pending' ? '12.345.678/0001-90' : undefined,
          email: `${suffix}.${tag}@clinic.test`,
          enabled,
        }),
      );
      orgIds.push(o.id);
      return o;
    };
    ids.pending = (await mk('pending', false)).id;
    ids.active = (await mk('active', true)).id;
    const s = await mk('suspended', true);
    // Old backoffice path: enable stamps approvedAt, disable keeps it → suspended.
    await app.get(BackofficeService).disableOrganization(s.id);
    ids.suspended = s.id;
    await ds.getRepository(User).save({
      email: `owner.${tag}@clinic.test`,
      firstName: 'Dona',
      lastName: 'Clínica',
      password: 'x',
      isActive: true,
      orgRole: 'admin',
      organizationId: ids.active,
    });
  });

  afterAll(async () => {
    delete process.env.ADMIN_INTERNAL_TOKEN;
    if (app) await app.close();
    if (!ds) return;
    if (orgIds.length) {
      await ds.query(
        `DELETE FROM "audit_log" WHERE "organizationId" = ANY($1)`,
        [orgIds],
      );
      await ds.query(`DELETE FROM "users" WHERE "organizationId" = ANY($1)`, [
        orgIds,
      ]);
      await ds.getRepository(Organization).delete(orgIds);
    }
    await ds.destroy();
  });

  const auth = (r: request.Test) =>
    r.set('Authorization', `Bearer ${TOKEN}`).set('X-Admin-Actor', ACTOR);
  const get = (path: string) =>
    auth(request(app.getHttpServer()).get(BASE + path));
  const post = (path: string) =>
    auth(request(app.getHttpServer()).post(BASE + path));
  const skip = () => !ds;

  it('rejects a wrong token with the contract error shape', async () => {
    if (skip()) return;
    const res = await request(app.getHttpServer())
      .get(`${BASE}/health`)
      .set('Authorization', 'Bearer nope')
      .set('X-Admin-Actor', ACTOR);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: expect.any(String) as string },
    });
  });

  it('503 when the token env is empty', async () => {
    if (skip()) return;
    process.env.ADMIN_INTERNAL_TOKEN = '';
    try {
      const res = await get('/health');
      expect(res.status).toBe(503);
      expect(code(res)).toBe('INTERNAL_API_DISABLED');
    } finally {
      process.env.ADMIN_INTERNAL_TOKEN = TOKEN;
    }
  });

  it('health', async () => {
    if (skip()) return;
    const res = await get('/health').expect(200);
    expect(res.body).toMatchObject({ ok: true, product: 'agendador' });
    expect(typeof (res.body as { version: unknown }).version).toBe('string');
  });

  it('stats counts each status', async () => {
    if (skip()) return;
    const res = await get('/stats').expect(200);
    const { tenants } = res.body as { tenants: Record<string, number> };
    for (const s of ['pending', 'active', 'suspended'])
      expect(tenants[s]).toBeGreaterThanOrEqual(1);
  });

  it('lists with the summary shape and excludes system-admin', async () => {
    if (skip()) return;
    const res = await get(`/tenants?q=${tag}`).expect(200);
    expect(page(res).total).toBe(3);
    const active = page(res).items.find((i) => i.id === ids.active);
    expect(active).toEqual({
      id: ids.active,
      name: `${tag} active`,
      document: null,
      slug: `${tag}-active`,
      status: 'active',
      createdAt: expect.stringMatching(/Z$/) as string,
      plan: null,
      ownerEmail: `owner.${tag}@clinic.test`,
    });
    const all = await get('/tenants?pageSize=100').expect(200);
    expect(page(all).items.some((i) => i.slug === 'system-admin')).toBe(false);
  });

  it.each(['pending', 'active', 'suspended'] as const)(
    'filters status=%s',
    async (status) => {
      if (skip()) return;
      const res = await get(`/tenants?status=${status}&q=${tag}`).expect(200);
      expect(page(res).total).toBe(1);
      expect(page(res).items[0]).toMatchObject({ id: ids[status], status });
    },
  );

  it('searches by document digits and by user email', async () => {
    if (skip()) return;
    const byDoc = await get('/tenants?q=345678000').expect(200);
    expect(idsOf(byDoc)).toContain(ids.pending);
    expect(page(byDoc).items.find((i) => i.id === ids.pending)?.document).toBe(
      '12345678000190',
    );
    const byUser = await get(`/tenants?q=owner.${tag}`).expect(200);
    expect(idsOf(byUser)).toEqual([ids.active]);
  });

  it('paginates', async () => {
    if (skip()) return;
    const p1 = await get(`/tenants?q=${tag}&page=1&pageSize=2`).expect(200);
    const p2 = await get(`/tenants?q=${tag}&page=2&pageSize=2`).expect(200);
    expect(page(p1).total).toBe(3);
    expect(page(p1).items).toHaveLength(2);
    expect(page(p2).items).toHaveLength(1);
    const seen = [...idsOf(p1), ...idsOf(p2)];
    expect(new Set(seen).size).toBe(3);
  });

  it.each(['pageSize=101', 'page=0', 'status=foo', 'pageSize=abc'])(
    '400 on %s',
    async (qs) => {
      if (skip()) return;
      const res = await get(`/tenants?${qs}`).expect(400);
      expect(code(res)).toBe('VALIDATION_ERROR');
    },
  );

  it('detail with users and extra', async () => {
    if (skip()) return;
    const res = await get(`/tenants/${ids.active}`).expect(200);
    const detail = res.body as { users: unknown; extra: unknown };
    expect(detail.users).toEqual([
      {
        id: expect.any(String) as string,
        name: 'Dona Clínica',
        email: `owner.${tag}@clinic.test`,
        role: 'admin',
        active: true,
      },
    ]);
    expect(detail.extra).toMatchObject({
      whatsappConnected: false,
      contactEmail: `active.${tag}@clinic.test`,
      approvedAt: expect.stringMatching(/Z$/) as string,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password|refreshToken/);
  });

  it.each(['00000000-0000-4000-8000-000000000000', 'not-a-uuid'])(
    '404 for %s',
    async (id) => {
      if (skip()) return;
      const res = await get(`/tenants/${id}`).expect(404);
      expect(code(res)).toBe('TENANT_NOT_FOUND');
    },
  );

  it('approve pending → active, then 409 on a second approve', async () => {
    if (skip()) return;
    const res = await post(`/tenants/${ids.pending}/approve`).expect(200);
    expect(res.body).toMatchObject({ id: ids.pending, status: 'active' });
    const again = await post(`/tenants/${ids.pending}/approve`).expect(409);
    expect(code(again)).toBe('INVALID_TRANSITION');
  });

  it.each([{}, { reason: '   ' }, { reason: 'x'.repeat(501) }])(
    'suspend 400 for %j',
    async (body) => {
      if (skip()) return;
      const res = await post(`/tenants/${ids.active}/suspend`)
        .send(body)
        .expect(400);
      expect(code(res)).toBe('VALIDATION_ERROR');
    },
  );

  it('suspend active → suspended records the reason; reactivate brings it back', async () => {
    if (skip()) return;
    const s = await post(`/tenants/${ids.active}/suspend`)
      .send({ reason: '  inadimplente  ' })
      .expect(200);
    expect((s.body as Summary).status).toBe('suspended');
    const [row] = await ds!.getRepository(AuditLog).find({
      where: { organizationId: ids.active, action: 'tenant.suspend' },
    });
    expect(row).toMatchObject({
      actorType: 'admin',
      data: { actor: ACTOR, reason: 'inadimplente' },
    });

    const bad = await post(`/tenants/${ids.active}/suspend`)
      .send({ reason: 'x' })
      .expect(409);
    expect(code(bad)).toBe('INVALID_TRANSITION');
    const r = await post(`/tenants/${ids.active}/reactivate`).expect(200);
    expect((r.body as Summary).status).toBe('active');
  });

  it('reactivate on a non-suspended tenant → 409', async () => {
    if (skip()) return;
    await post(`/tenants/${ids.suspended}/reactivate`).expect(200);
    const res = await post(`/tenants/${ids.suspended}/reactivate`).expect(409);
    expect(code(res)).toBe('INVALID_TRANSITION');
  });

  it('whatsapp: 404 for an unknown tenant, 400 on an invalid body, disconnect 204', async () => {
    if (skip()) return;
    const unknown = await post(
      '/tenants/00000000-0000-4000-8000-000000000000/whatsapp',
    )
      .send({
        phoneNumberId: '1',
        wabaId: '2',
        displayPhone: '+55',
        accessToken: 't',
      })
      .expect(404);
    expect(code(unknown)).toBe('TENANT_NOT_FOUND');
    const bad = await post(`/tenants/${ids.active}/whatsapp`)
      .send({})
      .expect(400);
    expect(code(bad)).toBe('VALIDATION_ERROR');
    await auth(
      request(app.getHttpServer()).delete(
        `${BASE}/tenants/${ids.active}/whatsapp`,
      ),
    ).expect(204);
  });

  it('hides the platform admin org (user with platform role admin): out of list and stats, 404 on detail and suspend', async () => {
    if (skip()) return;
    const before = (await get('/stats').expect(200)).body as unknown;
    const repo = ds!.getRepository(Organization);
    const o = await repo.save(
      repo.create({
        name: `${tag} internal`,
        slug: `${tag}-internal`,
        enabled: true,
      }),
    );
    orgIds.push(o.id);
    await ds!.getRepository(User).save({
      email: `root.${tag}@softv.test`,
      firstName: 'Root',
      lastName: 'Admin',
      password: 'x',
      isActive: true,
      role: 'admin',
      organizationId: o.id,
    });
    expect((await get('/stats').expect(200)).body).toEqual(before);
    expect(page(await get(`/tenants?q=${tag} internal`).expect(200))).toEqual({
      items: [],
      total: 0,
    });
    expect(code(await get(`/tenants/${o.id}`).expect(404))).toBe(
      'TENANT_NOT_FOUND',
    );
    expect(
      code(
        await post(`/tenants/${o.id}/suspend`)
          .send({ reason: 'x' })
          .expect(404),
      ),
    ).toBe('TENANT_NOT_FOUND');
    expect((await repo.findOneByOrFail({ id: o.id })).enabled).toBe(true);
  });

  it('the old backoffice and admin-management routes are gone (404)', async () => {
    if (skip()) return;
    const oid = ids.active;
    const gone: ['get' | 'post' | 'patch' | 'delete', string][] = [
      ['get', '/api/backoffice/organizations'],
      ['get', `/api/backoffice/organizations/${oid}`],
      ['get', '/api/backoffice/stats'],
      ['patch', `/api/backoffice/organizations/${oid}/enable`],
      ['patch', `/api/backoffice/organizations/${oid}/disable`],
      ['post', `/api/backoffice/organizations/${oid}/whatsapp`],
      ['delete', `/api/backoffice/organizations/${oid}/whatsapp`],
      ['get', '/api/admin-management/admins'],
      ['post', '/api/admin-management/create-admin'],
      ['delete', `/api/admin-management/admin/${oid}`],
    ];
    for (const [method, path] of gone)
      expect((await request(app.getHttpServer())[method](path)).status).toBe(
        404,
      );
  });
});
