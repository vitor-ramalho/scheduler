// Commission demo data, step 2 of `npm run seed:demo`: enriches the "Barbearia Exemplo" org created by
// scripts/seed-demo.ts (same users, professionals and services) with commission rules and ~30 appointments
// across this and last month. Uses DATABASE_URL from api/.env; refuses anything that is not localhost.
import { config } from 'dotenv';
import { join } from 'path';
import { ConflictException } from '@nestjs/common';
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
import { LoyaltyOutboxService } from '../src/integrations/loyalty-outbox.service';
import { EmailService } from '../src/notification/email.service';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Service } from '../src/services/entities/service.entity';
import { User } from '../src/users/entities/user.entity';
import { DepositService } from '../src/deposits/deposit.service';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';

config();

const SLUG = 'barbearia-exemplo';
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
    const org = await ds.getRepository(Organization).findOneBy({ slug: SLUG });
    if (!org)
      throw new Error(`Run scripts/seed-demo.ts first ("${SLUG}" not found)`);
    const owner = await ds
      .getRepository(User)
      .findOneByOrFail({ organizationId: org.id, orgRole: 'admin' });
    const byName = <T extends { name: string }>(rows: T[], name: string) => {
      const row = rows.find((r) => r.name === name);
      if (!row) throw new Error(`seed-demo.ts did not create "${name}"`);
      return row;
    };
    const allPros = await ds
      .getRepository(Professional)
      .findBy({ organization: { id: org.id } });
    const carlos = byName(allPros, 'Bruno Alves');
    const diego = byName(allPros, 'Diego Lima');
    const rafael = byName(allPros, 'Carla Souza');
    const svc = await ds.getRepository(Service).find({
      where: { organization: { id: org.id } },
      relations: ['professionals'],
    });
    const corte = byName(svc, 'Corte masculino');
    const barba = byName(svc, 'Barba');
    const combo = byName(svc, 'Corte + barba');
    const degrade = byName(svc, 'Sobrancelha');
    const clients = await ds.getRepository(Client).save(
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
    // "Usar comissão" and the retained-deposit option are off by default; the demo turns both on first.
    await commissions.updateSettings(org.id, {
      enabled: true,
      includeRetainedDeposit: true,
    });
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
        enqueueOnRealizado: () => Promise.resolve(),
      } as unknown as OsOutboxService,
      { enqueue: () => Promise.resolve() } as unknown as LoyaltyOutboxService,
      new DepositService(
        ds.getRepository(AppointmentDeposit),
        ds,
        new CommissionLedgerService(ds),
      ),
      new CommissionLedgerService(ds),
    );
    const asOwner = {
      by: 'staff' as const,
      actor: { type: 'user' as const, userId: owner.id },
    };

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
    const services = [corte, barba, combo, degrade, corte, combo];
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
      // only services this professional offers (seed-demo.ts decides who does what)
      const offered = services.filter((x) =>
        x.professionals.some((p) => p.id === prof.id),
      );
      const service = offered[i % offered.length];
      const date = new Date(
        base.getTime() + (day - 1) * 86_400_000 + 12 * 3_600_000,
      ); // noon, avoids DST edges
      const start = new Date(
        clinicDateRange(ymd(date), ymd(date))[0].getTime() +
          (9 + (i % 8)) * 3_600_000,
      );
      const a = await appointments
        .createAppointment(
          {
            clientId: clients[i % clients.length].id,
            serviceId: service.id,
            startDate: start,
          },
          org.id,
          prof.id,
        )
        .catch((e: unknown) => {
          if (e instanceof ConflictException) return null; // collides with a seed-demo.ts booking
          throw e;
        });
      if (!a) continue;
      const past = start < todayStart;
      const status: AppointmentStatus = past
        ? pastCycle[i % pastCycle.length]
        : i % 2
          ? 'confirmado'
          : 'agendado';
      if (status !== 'agendado')
        await appointments.updateStatus(a.id, org.id, status, asOwner);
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
      await appointments.updateStatus(carlosPaid.id, org.id, 'faltou', asOwner);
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
    console.log('Logins and passwords: see scripts/seed-demo.ts.');
  } finally {
    await ds.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
