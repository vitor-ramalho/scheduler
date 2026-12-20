// Real Postgres (DATABASE_URL). Skips when unreachable; every test uses its own org and cleans up.
// Boots the real AppModule: signed webhook POSTs -> conversation -> BookingService -> DB.
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { config } from 'dotenv';
import { createHmac, randomBytes } from 'node:crypto';
import { join } from 'path';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { Client } from '../src/clients/entities/client.entity';
import { WhatsappConversation } from '../src/conversation/entities/whatsapp-conversation.entity';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';
import { User } from '../src/users/entities/user.entity';
import { WhatsappConnection } from '../src/whatsapp/entities/whatsapp-connection.entity';
import { encryptToken } from '../src/whatsapp/token-crypto';
import { WhatsappApiClient } from '../src/whatsapp/whatsapp-api.client';

config();
const SECRET = 'e2e-app-secret';
const TOKEN_KEY = randomBytes(32).toString('base64');
process.env.META_APP_SECRET = SECRET;
process.env.WHATSAPP_TOKEN_KEY = TOKEN_KEY;

interface Sent {
  to: string;
  kind: 'text' | 'buttons' | 'list';
  body: string;
  options: { id: string; title: string }[];
}

describe('WhatsApp booking conversation (real Postgres)', () => {
  let ds: DataSource | null = null;
  let app: INestApplication;
  const sent: Sent[] = [];
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let seq = 0;

  const api = {
    sendText: jest.fn(async (_a: unknown, to: string, body: string) => {
      sent.push({ to, kind: 'text', body, options: [] });
      return 'wamid.out';
    }),
    sendButtons: jest.fn(
      async (_a: unknown, to: string, body: string, options: never[]) => {
        sent.push({ to, kind: 'buttons', body, options });
        return 'wamid.out';
      },
    ),
    sendList: jest.fn(
      async (
        _a: unknown,
        to: string,
        body: string,
        _label: string,
        options: never[],
      ) => {
        sent.push({ to, kind: 'list', body, options });
        return 'wamid.out';
      },
    ),
  };
  const email = {
    sendReceptionNotice: jest.fn(),
    sendAppointmentConfirmation: jest.fn(),
    sendProfessionalNotification: jest.fn(),
    sendAppointmentReminder: jest.fn(),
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
      console.warn('Postgres unreachable: skipping whatsapp-booking tests');
      return;
    }
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(WhatsappApiClient)
      .useValue(api)
      .overrideProvider(EmailService)
      .useValue(email)
      .compile();
    app = mod.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (!ds) return;
    if (userIds.length) await ds.getRepository(User).delete(userIds);
    if (orgIds.length) await ds.getRepository(Organization).delete(orgIds);
    await ds.destroy();
  });

  async function world() {
    const d = ds!;
    const tag = `wb${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    const org = await d.getRepository(Organization).save({
      name: `Clínica ${tag}`,
      slug: tag,
      enabled: true,
      address: 'Rua das Flores, 100',
      settings: {
        reminders: { email: false, whatsapp: false, leadHours: [24] },
        whatsappBooking: true,
      },
    });
    orgIds.push(org.id);
    const professional = await d.getRepository(Professional).save({
      name: 'Dra. Ana',
      organization: org,
      workingHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        start: '08:00',
        end: '18:00',
      })),
    });
    const service = await d.getRepository(Service).save({
      name: 'Limpeza',
      durationMin: 30,
      active: true,
      organization: org,
      professionals: [professional],
    });
    const phoneNumberId = `pn${tag}`;
    await d.getRepository(WhatsappConnection).save({
      organizationId: org.id,
      phoneNumberId,
      wabaId: 'waba',
      displayPhone: '+55 11 90000-0000',
      accessTokenEnc: encryptToken('tok', TOKEN_KEY),
      status: 'active',
      templates: {},
    });
    return { org, professional, service, phoneNumberId };
  }

  const waId = () => `55119${String(Date.now() + ++seq).slice(-8)}`;

  function user(w: { phoneNumberId: string; waId: string }) {
    const post = async (message: object) => {
      const raw = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba',
            changes: [
              {
                field: 'messages',
                value: {
                  messaging_product: 'whatsapp',
                  metadata: {
                    display_phone_number: '5511900000000',
                    phone_number_id: w.phoneNumberId,
                  },
                  contacts: [{ wa_id: w.waId, profile: { name: 'Cliente' } }],
                  messages: [
                    {
                      from: w.waId,
                      id: `wamid.in.${Date.now()}.${++seq}`,
                      timestamp: String(Math.floor(Date.now() / 1000)),
                      ...message,
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      await request(app.getHttpServer())
        .post('/api/whatsapp/webhook')
        .set('Content-Type', 'application/json')
        .set(
          'X-Hub-Signature-256',
          'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex'),
        )
        .send(raw)
        .expect(200);
    };
    return {
      text: (body: string) => post({ type: 'text', text: { body } }),
      list: (id: string) =>
        post({
          type: 'interactive',
          interactive: { type: 'list_reply', list_reply: { id, title: 'x' } },
        }),
      button: (id: string) =>
        post({
          type: 'interactive',
          interactive: {
            type: 'button_reply',
            button_reply: { id, title: 'x' },
          },
        }),
      last: () => [...sent].reverse().find((s) => s.to === w.waId)!,
      // the first offered row of the list just sent
      firstRow: () =>
        [...sent].reverse().find((s) => s.to === w.waId && s.kind === 'list')!
          .options[0].id,
    };
  }

  // menu -> service -> day -> slot, for a number that is not a client yet.
  async function toSlot(u: ReturnType<typeof user>) {
    await u.text('oi');
    await u.button('menu:book');
    await u.list(u.firstRow()); // service
    await u.list(u.firstRow()); // day (one professional: step skipped)
    await u.list(u.firstRow()); // slot
  }

  it('books through the whole conversation and shows it in the Agenda', async () => {
    if (!ds) return;
    const w = await world();
    const me = waId();
    const u = user({ phoneNumberId: w.phoneNumberId, waId: me });

    await u.text('oi');
    expect(u.last().options.map((o) => o.id)).toEqual([
      'menu:book',
      'menu:mine',
      'menu:human',
    ]);
    await u.button('menu:book');
    expect(u.last().options[0]).toMatchObject({
      id: `svc:${w.service.id}`,
      title: 'Limpeza',
    });
    await u.list(u.firstRow());
    expect(u.last().options[0].id).toMatch(/^day:\d{4}-\d{2}-\d{2}$/);
    await u.list(u.firstRow());
    const slotId = u.firstRow();
    const [startIso, professionalId] = slotId.slice('slot:'.length).split('|');
    expect(professionalId).toBe(w.professional.id);
    await u.list(slotId);
    expect(u.last().body).toContain('Qual o seu nome completo?');
    await u.text('Maria da Silva');
    expect(u.last().options.map((o) => o.id)).toEqual([
      'confirm:yes',
      'confirm:no',
    ]);
    await u.button('confirm:yes');

    const confirmation = u.last();
    expect(confirmation.kind).toBe('text');
    for (const part of ['Limpeza', 'Dra. Ana', w.org.name, 'Rua das Flores']) {
      expect(confirmation.body).toContain(part);
    }

    const [appt] = await ds.getRepository(Appointment).find({
      where: { organization: { id: w.org.id } },
      relations: ['client', 'service'],
    });
    expect(appt.source).toBe('whatsapp');
    expect(appt.status).toBe('agendado');
    expect(new Date(appt.startDate).toISOString()).toBe(startIso);
    expect(appt.service?.id).toBe(w.service.id);
    const client = await ds
      .getRepository(Client)
      .findOneByOrFail({ id: appt.client.id });
    expect(client).toMatchObject({
      name: 'Maria da Silva',
      waId: me,
      whatsappConsentSource: 'whatsapp',
    });

    // authenticated GET /appointments for that org
    const admin = await ds.getRepository(User).save({
      email: `${w.org.slug}@example.com`,
      firstName: 'Rec',
      lastName: 'Epção',
      password: 'x',
      isActive: true,
      orgRole: 'admin',
      organizationId: w.org.id,
    });
    userIds.push(admin.id);
    const token = app
      .get(JwtService)
      .sign(
        { sub: admin.id, email: admin.email, organizationId: w.org.id },
        { secret: app.get(ConfigService).get<string>('app.jwt.secret') },
      );
    const res = await request(app.getHttpServer())
      .get('/api/appointments')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe(appt.id);
  });

  it('two numbers confirming the same slot at once: one appointment, the other is told', async () => {
    if (!ds) return;
    const w = await world();
    const a = user({ phoneNumberId: w.phoneNumberId, waId: waId() });
    const b = user({ phoneNumberId: w.phoneNumberId, waId: waId() });
    for (const u of [a, b]) {
      await toSlot(u);
      await u.text('Fulano');
    }
    // both walked the same first slot of the same first day
    await Promise.all([a.button('confirm:yes'), b.button('confirm:yes')]);

    expect(
      await ds
        .getRepository(Appointment)
        .count({ where: { organization: { id: w.org.id } } }),
    ).toBe(1);
    const lasts = [a.last(), b.last()];
    expect(lasts.filter((l) => l.kind === 'text')).toHaveLength(1);
    const loser = lasts.find((l) => l.kind === 'list')!;
    expect(loser.body).toContain('acabou de ser ocupado');
  });

  it('handoff stops the bot until the clinic releases it', async () => {
    if (!ds) return;
    const w = await world();
    const me = waId();
    const u = user({ phoneNumberId: w.phoneNumberId, waId: me });
    await u.text('oi');
    await u.button('menu:human');
    const count = sent.length;
    await u.text('alguém aí?');
    expect(sent.length).toBe(count);

    const admin = await ds.getRepository(User).save({
      email: `${w.org.slug}@example.com`,
      firstName: 'Rec',
      lastName: 'Epção',
      password: 'x',
      isActive: true,
      orgRole: 'admin',
      organizationId: w.org.id,
    });
    userIds.push(admin.id);
    const auth = {
      Authorization: `Bearer ${app
        .get(JwtService)
        .sign(
          { sub: admin.id, email: admin.email, organizationId: w.org.id },
          { secret: app.get(ConfigService).get<string>('app.jwt.secret') },
        )}`,
    };
    const list = await request(app.getHttpServer())
      .get('/api/whatsapp/conversations?handoff=true')
      .set(auth)
      .expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].waId).toBe(me);
    await request(app.getHttpServer())
      .post(`/api/whatsapp/conversations/${me}/release`)
      .set(auth)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/whatsapp/conversations/5511000000000/release')
      .set(auth)
      .expect(404);
    const row = await ds
      .getRepository(WhatsappConversation)
      .findOneByOrFail({ organizationId: w.org.id, waId: me });
    expect(row.handoffUntil).toBeNull();
    await u.text('oi');
    expect(u.last().kind).toBe('buttons');
  });
});
