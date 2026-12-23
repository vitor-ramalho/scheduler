/**
 * Local demo data for the public booking link + Pix deposit (docs/specs/link-publico-sinal/STATUS.md).
 *
 *   npm run seed:demo   # recreates "Barbearia Exemplo": this file (link + deposit), then
 *                       # scripts/seed-comissao-demo.ts (commission rules + ~30 appointments)
 *
 * LOCAL ONLY: the passwords below are public test passwords. Never run this against production.
 */
import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import cliDataSource from '../src/config/typeorm.config';
import { Organization } from '../src/organizations/entities/organization.entity';
import { User } from '../src/users/entities/user.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';
import { Client } from '../src/clients/entities/client.entity';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';
import {
  buildPixBrCode,
  normalizePixText,
  txidFromId,
} from '../src/deposits/pix/pix-brcode';
import { addDays, localDate, zonedToUtc } from '../src/booking/availability';
import { newPublicToken } from '../src/booking/public-booking.service';

// same connection as the migrations CLI (DATABASE_URL), without the SQL log
const dataSource = new DataSource({ ...cliDataSource.options, logging: false });

const SLUG = 'barbearia-exemplo';
const TZ = 'America/Sao_Paulo';
// Local test logins (also listed in STATUS.md without the password).
const ADMIN = {
  email: 'dono@barbearia-exemplo.test',
  password: 'Exemplo#2026',
};
const STAFF = {
  email: 'recepcao@barbearia-exemplo.test',
  password: 'Exemplo#2026',
};
// Pix "chave aleatória" (EVP) for tests only: a BR Code with it is well-formed but nobody receives the money.
const PIX_KEY = '123e4567-e12b-12d1-a456-426655440000';

const weekdays = (days: number[], start: string, end: string) =>
  days.map((weekday) => ({ weekday, start, end }));

async function reset() {
  await dataSource.transaction(async (em) => {
    const org = await em.findOne(Organization, { where: { slug: SLUG } });
    if (!org) return;
    // audit_log and users have no cascade; everything else (incl. commissions) cascades from the org
    await em.query(`DELETE FROM "audit_log" WHERE "organizationId" = $1`, [
      org.id,
    ]);
    await em.query(`DELETE FROM "users" WHERE "organizationId" = $1`, [org.id]);
    await em.delete(Organization, org.id);
  });
}

async function seed() {
  await dataSource.transaction(async (em) => {
    const org = await em.save(
      em.create(Organization, {
        name: 'Barbearia Exemplo',
        slug: SLUG,
        phone: '11987650000',
        email: 'contato@barbearia-exemplo.test',
        address: 'Rua das Flores, 100 — Centro, São Paulo',
        enabled: true,
        timezone: TZ,
        pixKeyType: 'evp',
        pixKey: PIX_KEY,
        pixMerchantName: 'BARBEARIA EXEMPLO',
        pixCity: 'SAO PAULO',
        settings: {
          booking: {
            publicEnabled: true,
            minNoticeMin: 60,
            maxDays: 14,
            bufferMin: 0,
            cancelMinNoticeH: 2,
            color: '#1E3A8A',
            logoUrl: null,
            description:
              'Corte, barba e sobrancelha no centro. Agende em menos de 1 minuto.',
          },
          deposit: {
            enabled: true,
            kind: 'fixed',
            value: 2000,
            deadlineMin: 15,
            onlyNewClients: false,
            refundMinNoticeH: 24,
            policyText:
              'O sinal é descontado do valor do atendimento. Cancelando até 24 h antes, devolvemos; depois disso ou em caso de falta, ele fica retido.',
          },
        },
      }),
    );

    const hash = (p: string) => bcrypt.hash(p, 10);
    await em.save([
      em.create(User, {
        email: ADMIN.email,
        firstName: 'Dono',
        lastName: 'Exemplo',
        password: await hash(ADMIN.password),
        isActive: true,
        role: 'user',
        orgRole: 'admin',
        organizationId: org.id,
      }),
      em.create(User, {
        email: STAFF.email,
        firstName: 'Recepção',
        lastName: 'Exemplo',
        password: await hash(STAFF.password),
        isActive: true,
        role: 'user',
        orgRole: 'staff',
        organizationId: org.id,
      }),
    ]);

    const mk = (
      name: string,
      workingHours: { weekday: number; start: string; end: string }[],
    ) =>
      em.create(Professional, {
        name,
        workingHours,
        organization: org,
      });
    const [bruno, carla, diego] = await em.save([
      mk('Bruno Alves', [
        ...weekdays([1, 2, 3, 4, 5], '09:00', '12:00'),
        ...weekdays([1, 2, 3, 4, 5], '13:00', '19:00'),
      ]),
      mk('Carla Souza', [...weekdays([2, 3, 4, 5, 6], '10:00', '18:00')]),
      mk('Diego Lima', [...weekdays([0, 1, 2, 3, 4, 5, 6], '08:00', '20:00')]),
    ]);

    const svc = (
      name: string,
      durationMin: number,
      price: number | null,
      professionals: Professional[],
      extra: Partial<Service> = {},
    ) =>
      em.create(Service, {
        name,
        durationMin,
        price,
        active: true,
        onlineVisible: true,
        hidePrice: false,
        deposit: null,
        professionals,
        organization: org,
        ...extra,
      });
    const [corte, barba, combo, sobrancelha] = await em.save([
      svc('Corte masculino', 30, 50, [bruno, carla, diego]),
      svc('Barba', 30, 40, [bruno, diego]),
      svc('Corte + barba', 60, 80, [bruno, diego], {
        deposit: { enabled: true, kind: 'fixed', value: 3000 },
      }),
      // no deposit for this one: shows the link working without a Pix step
      svc('Sobrancelha', 15, 20, [carla, diego], {
        deposit: { enabled: false },
      }),
      // price hidden on the link
      svc('Platinado', 120, 250, [carla], { hidePrice: true }),
    ]);

    const [ana, joao, maria] = await em.save([
      em.create(Client, {
        name: 'Ana Cliente',
        phone: '11987651111',
        email: null,
        organization: org,
      }),
      em.create(Client, {
        name: 'João Cliente',
        phone: '11987652222',
        email: null,
        organization: org,
      }),
      em.create(Client, {
        name: 'Maria Cliente',
        phone: '11987653333',
        email: null,
        organization: org,
      }),
    ]);

    // Appointments on the next days, in the business time zone.
    const today = localDate(new Date(), TZ);
    const at = (dayOffset: number, time: string) =>
      zonedToUtc(addDays(today, dayOffset), time, TZ);
    const appt = (
      client: Client,
      professional: Professional,
      service: Service,
      dayOffset: number,
      time: string,
      extra: Partial<Appointment> = {},
    ) =>
      em.create(Appointment, {
        client,
        professional,
        service,
        organization: org,
        startDate: at(dayOffset, time),
        endDate: new Date(
          at(dayOffset, time).getTime() + service.durationMin * 60_000,
        ),
        status: 'agendado',
        source: 'agenda',
        notes: null,
        publicToken: null,
        ...extra,
      });
    const [, , linkPaid, linkPending] = await em.save([
      appt(ana, bruno, corte, 1, '09:00'),
      appt(joao, bruno, barba, 1, '10:00', {
        status: 'confirmado',
        source: 'whatsapp',
      }),
      appt(maria, bruno, combo, 2, '15:00', {
        status: 'confirmado',
        source: 'link_publico',
        publicToken: newPublicToken(),
      }),
      appt(joao, bruno, combo, 2, '11:00', {
        status: 'aguardando_sinal',
        source: 'link_publico',
        publicToken: newPublicToken(),
      }),
      appt(ana, carla, sobrancelha, 2, '17:00', {
        status: 'confirmado',
        source: 'link_publico',
        publicToken: newPublicToken(),
      }),
      appt(maria, bruno, corte, -1, '16:00', {
        status: 'realizado',
        priceCents: Math.round(Number(corte.price) * 100), // the app snapshots it on realizado
      }),
    ]);

    const deposit = (a: Appointment, extra: Partial<AppointmentDeposit>) => {
      const id = randomUUID();
      return em.create(AppointmentDeposit, {
        id,
        organizationId: org.id,
        appointmentId: a.id,
        amountCents: 3000,
        brCode: buildPixBrCode({
          key: PIX_KEY,
          name: normalizePixText('BARBEARIA EXEMPLO', 25),
          city: normalizePixText('SAO PAULO', 15),
          amountCents: 3000,
          txid: txidFromId(id),
        }),
        refundMinNoticeH: 24,
        policyText: null,
        status: 'aguardando',
        deadlineAt: new Date(Date.now() + 15 * 60_000),
        customerReportedAt: null,
        confirmedAt: null,
        confirmedByUserId: null,
        confirmMethod: null,
        resolvedAt: null,
        resolvedByUserId: null,
        resolutionReason: null,
        createdAt: new Date(Date.now() - 10 * 60_000),
        ...extra,
      });
    };
    await em.save([
      deposit(linkPaid, {
        status: 'pago',
        confirmedAt: new Date(),
        confirmMethod: 'manual',
      }),
      // "já paguei" pressed, waiting for the front desk: shows the highlight in the panel
      deposit(linkPending, {
        customerReportedAt: new Date(),
        deadlineAt: new Date(Date.now() + 12 * 3_600_000),
      }),
    ]);

    console.log(`Seeded "${org.name}" (/agendar/${SLUG}).`);
    console.log(
      `Booking pages: /agendar/${SLUG}/r/${linkPaid.publicToken} (paid), /agendar/${SLUG}/r/${linkPending.publicToken} (awaiting check)`,
    );
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    throw new Error('Refusing to seed: DATABASE_URL must point to localhost');
  }
  await dataSource.initialize();
  try {
    if (process.argv.includes('--reset')) await reset();
    if (
      await dataSource
        .getRepository(Organization)
        .exist({ where: { slug: SLUG } })
    ) {
      console.log(
        `"${SLUG}" already exists: nothing to do (use --reset to recreate it).`,
      );
      return;
    }
    await seed();
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
