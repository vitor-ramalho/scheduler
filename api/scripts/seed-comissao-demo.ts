// Local demo data for the commission feature. Recreates the "Barbearia Exemplo" org from scratch on each run.
// Run: npm run seed:comissao   (uses DATABASE_URL from api/.env; refuses anything that is not localhost)
import * as bcrypt from 'bcrypt';
import { config } from 'dotenv';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { AppointmentsService } from '../src/appointments/appointments.service';
import {
  Appointment,
  AppointmentStatus,
} from '../src/appointments/entities/appointment.entity';
import { Client } from '../src/clients/entities/client.entity';
import { CommissionLedgerService } from '../src/commissions/commission-ledger.service';
import { CommissionsService } from '../src/commissions/commissions.service';
import {
  clinicDateRange,
  clinicDayRange,
  clinicMonthRange,
} from '../src/common/time/clinic-time';
import { OsOutboxService } from '../src/integrations/os-outbox.service';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';
import { User } from '../src/users/entities/user.entity';

config();

const SLUG = 'barbearia-exemplo';
// Local test credentials only (never used outside a dev database).
const USERS = [
  {
    email: 'dono@barbearia-exemplo.local',
    password: 'Comissao@2026',
    firstName: 'Dona',
    lastName: 'Marta',
    orgRole: 'admin' as const,
  },
  {
    email: 'recepcao@barbearia-exemplo.local',
    password: 'Recepcao@2026',
    firstName: 'Lia',
    lastName: 'Recepção',
    orgRole: 'staff' as const,
  },
];

const ymd = (d: Date) =>
  d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    throw new Error('Refusing to seed: DATABASE_URL must point to localhost');
  }
  const ds = await new DataSource({
    type: 'postgres',
    url,
    entities: [join(__dirname, '..', 'src', '**', '*.entity.ts')],
    synchronize: false,
  }).initialize();
  try {
    const old = await ds.getRepository(Organization).findOneBy({ slug: SLUG });
    if (old) {
      await ds.query(`DELETE FROM "users" WHERE "organizationId" = $1`, [
        old.id,
      ]);
      await ds.getRepository(Organization).delete(old.id); // cascades to everything below
    }
    const org = await ds.getRepository(Organization).save({
      name: 'Barbearia Exemplo',
      slug: SLUG,
      enabled: true,
      phone: '11999990000',
      address: 'Rua das Tesouras, 100 - São Paulo',
    });
    const [owner] = await Promise.all(
      USERS.map(async (u) =>
        ds.getRepository(User).save({
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          password: await bcrypt.hash(u.password, 10),
          isActive: true,
          role: 'user',
          orgRole: u.orgRole,
          organizationId: org.id,
        }),
      ),
    );

    const hours = [1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      start: '09:00',
      end: '19:00',
    }));
    const [carlos, diego, rafael] = await ds
      .getRepository(Professional)
      .save(
        ['Carlos', 'Diego', 'Rafael'].map((name) => ({
          name,
          workingHours: hours,
          organization: org,
        })),
      );
    const svc = await ds.getRepository(Service).save([
      {
        name: 'Corte',
        durationMin: 30,
        price: 45,
        organization: org,
        professionals: [carlos, diego, rafael],
      },
      {
        name: 'Barba',
        durationMin: 30,
        price: 35,
        organization: org,
        professionals: [carlos, diego, rafael],
      },
      {
        name: 'Corte + Barba',
        durationMin: 60,
        price: 70,
        organization: org,
        professionals: [carlos, diego, rafael],
      },
      {
        name: 'Corte degradê',
        durationMin: 45,
        price: 55.9,
        organization: org,
        professionals: [carlos, diego],
      },
      {
        name: 'Hidratação (sem preço)',
        durationMin: 30,
        price: null,
        organization: org,
        professionals: [rafael],
      },
    ]);
    const [corte, barba, combo, degrade, hidratacao] = svc;
    const clients = await ds
      .getRepository(Client)
      .save(
        [
          'Ana Souza',
          'Bruno Lima',
          'Caio Rocha',
          'Davi Melo',
          'Enzo Prado',
          'Felipe Dias',
          'Gustavo Reis',
          'Heitor Alves',
        ].map((name, i) => ({
          name,
          phone: `1197000000${i}`,
          organization: org,
        })),
      );

    const commissions = new CommissionsService(ds);
    await commissions.updateRule(org.id, carlos.id, {
      enabled: true,
      defaultPercent: 40,
      overrides: [{ serviceId: barba.id, percent: 50 }],
    });
    await commissions.updateRule(org.id, diego.id, {
      enabled: true,
      defaultPercent: 35,
      overrides: [{ serviceId: degrade.id, percent: 45.5 }],
    });
    await commissions.updateRule(org.id, rafael.id, {
      enabled: true,
      defaultPercent: 30,
      overrides: [],
    });

    const appointments = new AppointmentsService(
      ds.getRepository(Appointment),
      ds.getRepository(Client),
      ds.getRepository(Professional),
      ds.getRepository(Service),
      {} as unknown as EmailService,
      {
        enqueueOnRealizado: async () => undefined,
      } as unknown as OsOutboxService,
      new CommissionLedgerService(ds),
    );

    // 30 appointments: 14 last month, 16 this month; past ones mostly realizado, future ones booked.
    const now = new Date();
    const [prevStart] = clinicMonthRange(now, -1);
    const [curStart] = clinicMonthRange(now, 0);
    const [todayStart] = clinicDayRange(now);
    const prevDays = [2, 4, 5, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23, 26];
    const curDays = [1, 2, 3, 5, 8, 9, 10, 12, 15, 16, 17, 19, 22, 26, 29, 30];
    const pastCycle: AppointmentStatus[] = [
      'realizado',
      'realizado',
      'realizado',
      'faltou',
      'realizado',
      'realizado',
      'cancelado',
    ];
    const pros = [carlos, diego, rafael];
    const services = [corte, barba, combo, degrade, corte, hidratacao, combo];
    const plan = [
      ...prevDays.map((day) => ({ base: prevStart, day })),
      ...curDays.map((day) => ({ base: curStart, day })),
    ];
    const created: {
      id: string;
      prof: Professional;
      past: boolean;
      prev: boolean;
    }[] = [];
    for (const [i, { base, day }] of plan.entries()) {
      const prof = pros[i % 3];
      let service = services[i % services.length];
      if (service === hidratacao && prof !== rafael) service = corte;
      if (service === degrade && prof === rafael) service = barba;
      const date = new Date(
        base.getTime() + (day - 1) * 86_400_000 + 12 * 3_600_000,
      ); // noon, avoids DST edges
      const start = new Date(
        clinicDateRange(ymd(date), ymd(date))[0].getTime() +
          (9 + (i % 8)) * 3_600_000,
      );
      const a = await appointments.createAppointment(
        {
          clientId: clients[i % clients.length].id,
          serviceId: service.id,
          startDate: start,
        },
        org.id,
        prof.id,
      );
      const past = start < todayStart;
      const status: AppointmentStatus = past
        ? pastCycle[i % pastCycle.length]
        : i % 2
          ? 'confirmado'
          : 'agendado';
      if (status !== 'agendado')
        await appointments.updateStatus(a.id, org.id, status, owner.id);
      created.push({ id: a.id, prof, past, prev: base === prevStart });
    }

    // Last month: Carlos already paid; one of his paid appointments is later corrected → reversal this month.
    const prevTo = ymd(new Date(curStart.getTime() - 12 * 3_600_000));
    await commissions.createClosing(org.id, owner.id, {
      professionalId: carlos.id,
      from: ymd(prevStart),
      to: prevTo,
      paidAt: ymd(new Date(curStart.getTime() + 4 * 86_400_000)),
      paymentMethod: 'pix',
      note: 'Fechamento do mês anterior',
    });
    const carlosPaid = created.find(
      (c) => c.prev && c.prof === carlos && c.past,
    );
    if (carlosPaid)
      await appointments.updateStatus(
        carlosPaid.id,
        org.id,
        'faltou',
        owner.id,
      );
    await commissions.createAdjustment(org.id, owner.id, {
      professionalId: diego.id,
      amountCents: 5000,
      reason: 'Bônus por meta de atendimentos',
    });
    await commissions.createAdjustment(org.id, owner.id, {
      professionalId: rafael.id,
      amountCents: -1500,
      reason: 'Desconto de produto retirado do estoque',
    });

    const [{ n }] = await ds.query<{ n: string }[]>(
      `SELECT count(*) AS n FROM "commission_entries" WHERE "organizationId" = $1`,
      [org.id],
    );
    console.log(
      `Seeded "Barbearia Exemplo": ${created.length} appointments, ${n} commission entries.`,
    );
    console.log(
      `Logins: ${USERS.map((u) => `${u.email} (${u.orgRole})`).join(', ')} — passwords in this file.`,
    );
  } finally {
    await ds.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
