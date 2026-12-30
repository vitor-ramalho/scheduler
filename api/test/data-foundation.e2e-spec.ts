import { DepositService } from '../src/deposits/deposit.service';
import { DepositExpiry } from '../src/booking/deposit-expiry';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';
// Integration test against the real dev Postgres (DATABASE_URL, migrations applied).
// Skips itself when the database is unreachable. Creates its own throwaway
// organizations and deletes them (cascade) afterwards.
import { config } from 'dotenv';
import { join } from 'path';
import { DataSource, QueryFailedError } from 'typeorm';
import { Organization } from '../src/organizations/entities/organization.entity';
import { ClientsService } from '../src/clients/clients.service';
import { ConflictException } from '@nestjs/common';
import { User } from '../src/users/entities/user.entity';
import { Client } from '../src/clients/entities/client.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { Service } from '../src/services/entities/service.entity';
import { AppointmentsService } from '../src/appointments/appointments.service';
import { CommissionLedgerService } from '../src/commissions/commission-ledger.service';
import { OsOutboxService } from '../src/integrations/os-outbox.service';
import { LoyaltyOutboxService } from '../src/integrations/loyalty-outbox.service';
import { EmailService } from '../src/notification/email.service';

config();

describe('data foundation (real Postgres)', () => {
  let ds: DataSource | null = null;
  const orgIds: string[] = [];
  const tag = `it${Date.now()}`;

  const newOrg = async (n: string) => {
    const org = await ds!.getRepository(Organization).save({
      name: `${tag}-${n}`,
      slug: `${tag}-${n}`,
    });
    orgIds.push(org.id);
    return org;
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
      console.warn('Postgres unreachable: skipping data foundation tests');
    }
  });

  afterAll(async () => {
    if (!ds) return;
    for (const id of orgIds) {
      await ds.getRepository(Organization).delete(id);
    }
    await ds.destroy();
  });

  it('allows the same phone in two organizations, rejects it in the same one', async () => {
    if (!ds) return;
    const [a, b] = [await newOrg('a'), await newOrg('b')];
    const clients = ds.getRepository(Client);
    const make = (org: Organization, extra = {}) =>
      clients.save(
        clients.create({
          name: 'Ana',
          phone: '11999990000',
          organization: org,
          ...extra,
        }),
      );

    await make(a);
    await make(b);
    const error = await make(a).catch((e) => e);
    expect(error).toBeInstanceOf(QueryFailedError);
    expect(error.constraint).toBe('UQ_clients_org_phone');
  });

  it('creates clients without email, and rejects a repeated email in one org', async () => {
    if (!ds) return;
    const org = await newOrg('c');
    const clients = ds.getRepository(Client);
    const make = (phone: string, email?: string) =>
      clients.save(
        clients.create({ name: 'Bia', phone, email, organization: org }),
      );

    await make('1');
    await make('2'); // two clients without email do not collide
    await make('3', 'bia@x.com');
    const error = await make('4', 'bia@x.com').catch((e) => e);
    expect(error.constraint).toBe('UQ_clients_org_email');
  });

  it('saves and returns professional workingHours', async () => {
    if (!ds) return;
    const org = await newOrg('d');
    const repo = ds.getRepository(Professional);
    const workingHours = [{ weekday: 1, start: '08:00', end: '12:00' }];
    const saved = await repo.save(
      repo.create({ name: 'Dr', workingHours, organization: org }),
    );
    expect((await repo.findOneByOrFail({ id: saved.id })).workingHours).toEqual(
      workingHours,
    );
    expect(
      (await repo.save(repo.create({ name: 'Dr2', organization: org })))
        .workingHours,
    ).toEqual([]);
  });

  it('two concurrent creates for the same slot save exactly one appointment', async () => {
    if (!ds) return;
    const org = await newOrg('e');
    const client = await ds.getRepository(Client).save({
      name: 'Cris',
      phone: '9',
      organization: org,
    });
    const professional = await ds
      .getRepository(Professional)
      .save({ name: 'Dr', organization: org });
    const service = new AppointmentsService(
      ds.getRepository(Appointment),
      ds.getRepository(Client),
      ds.getRepository(Professional),
      ds.getRepository(Service),
      { sendAppointmentConfirmation: jest.fn() } as unknown as EmailService,
      { enqueueOnRealizado: jest.fn() } as unknown as OsOutboxService,
      { enqueue: () => Promise.resolve() } as unknown as LoyaltyOutboxService,
      new DepositService(
        ds.getRepository(AppointmentDeposit),
        ds,
        new CommissionLedgerService(ds),
      ),
      new CommissionLedgerService(ds),
    );
    const dto = {
      clientId: client.id,
      startDate: new Date('2031-05-05T13:00:00Z'),
      endDate: new Date('2031-05-05T13:30:00Z'),
    };

    const results = await Promise.allSettled([
      service.createAppointment(dto, org.id, professional.id),
      service.createAppointment(dto, org.id, professional.id),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await ds
        .getRepository(Appointment)
        .count({ where: { professional: { id: professional.id } } }),
    ).toBe(1);
  });

  it('ClientsService: same-org duplicate -> 409 with existing, other org ok, GET carries the consenting user name', async () => {
    if (!ds) return;
    const [a, b] = [await newOrg('da'), await newOrg('db')];
    const service = new ClientsService(ds.getRepository(Client));
    const user = await ds.getRepository(User).findOne({ where: {} });
    const first = await service.create(
      { name: 'Ana', phone: '(11) 99999-0001', email: 'Ana@X.com' },
      a.id,
    );
    const dupPhone = await service
      .create({ name: 'Outra', phone: '+55 11 99999-0001' }, a.id)
      .catch((e) => e);
    expect(dupPhone).toBeInstanceOf(ConflictException);
    expect(dupPhone.getResponse()).toMatchObject({
      code: 'CLIENT_DUPLICATE',
      field: 'phone',
      existing: { id: first.id, name: 'Ana' },
    });
    const dupMail = await service
      .create({ name: 'Outra', phone: '11988880000', email: 'ana@x.COM' }, a.id)
      .catch((e) => e);
    expect(dupMail.getResponse()).toMatchObject({ field: 'email' });
    await service.create({ name: 'Ana', phone: '11999990001' }, b.id);
    await service.update(first.id, { phone: '11999990001' }, a.id);

    if (user) {
      await service.update(first.id, { whatsappConsent: true }, a.id, user.id);
      const [row] = await service.findAll(a.id);
      expect(row.whatsappConsentByName).toBe(
        `${user.firstName} ${user.lastName}`.trim(),
      );
      expect(row).not.toHaveProperty('whatsappConsentBy');
      expect(row.name).toBe('Ana');
      expect(row.whatsappConsentSource).toBe('recepcao');
    }
  });
});
