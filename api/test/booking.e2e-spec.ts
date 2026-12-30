import { DepositService } from '../src/deposits/deposit.service';
import { DepositExpiry } from '../src/booking/deposit-expiry';
import { AppointmentDeposit } from '../src/deposits/entities/appointment-deposit.entity';
// Real Postgres (DATABASE_URL). Skips when unreachable; cleans up its own org.
import { config } from 'dotenv';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { Organization } from '../src/organizations/entities/organization.entity';
import { Client } from '../src/clients/entities/client.entity';
import { Professional } from '../src/professional/entities/professional.entity';
import { Appointment } from '../src/appointments/entities/appointment.entity';
import { Service } from '../src/services/entities/service.entity';
import { AppointmentsService } from '../src/appointments/appointments.service';
import { CommissionLedgerService } from '../src/commissions/commission-ledger.service';
import { OsOutboxService } from '../src/integrations/os-outbox.service';
import { LoyaltyOutboxService } from '../src/integrations/loyalty-outbox.service';
import { EmailService } from '../src/notification/email.service';
import { BookingService, SlotTakenError } from '../src/booking/booking.service';

config();

describe('booking (real Postgres)', () => {
  let ds: DataSource | null = null;
  let orgId: string | null = null;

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
      console.warn('Postgres unreachable: skipping booking tests');
    }
  });

  afterAll(async () => {
    if (!ds) return;
    if (orgId) await ds.getRepository(Organization).delete(orgId);
    await ds.destroy();
  });

  it('two concurrent book() calls on one slot: one wins, one SlotTakenError', async () => {
    if (!ds) return;
    const tag = `bk${Date.now()}`;
    const org = await ds.getRepository(Organization).save({
      name: tag,
      slug: tag,
    });
    orgId = org.id;
    const [c1, c2] = await ds.getRepository(Client).save([
      { name: 'A', phone: '1', organization: org },
      { name: 'B', phone: '2', organization: org },
    ]);
    // Every weekday 08-12 local; the slot is 3 days ahead (inside the 14-day booking window).
    const professional = await ds.getRepository(Professional).save({
      name: 'Dr',
      organization: org,
      workingHours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        start: '08:00',
        end: '12:00',
      })),
    });
    const svc = await ds.getRepository(Service).save({
      name: 'Consulta',
      durationMin: 30,
      organization: org,
      professionals: [professional],
    });
    const email = {
      sendAppointmentConfirmation: jest.fn(),
      sendProfessionalNotification: jest.fn(),
      sendReceptionNotice: jest.fn(),
    } as unknown as EmailService;
    const appointmentsService = new AppointmentsService(
      ds.getRepository(Appointment),
      ds.getRepository(Client),
      ds.getRepository(Professional),
      ds.getRepository(Service),
      email,
      { enqueueOnRealizado: jest.fn() } as unknown as OsOutboxService,
      { enqueue: () => Promise.resolve() } as unknown as LoyaltyOutboxService,
      new DepositService(
        ds.getRepository(AppointmentDeposit),
        ds,
        new CommissionLedgerService(ds),
      ),
      new CommissionLedgerService(ds),
    );
    const booking = new BookingService(
      ds.getRepository(Service),
      ds.getRepository(Appointment),
      ds.getRepository(Client),
      ds.getRepository(Organization),
      appointmentsService,
      email,
      {
        run: (org: string) =>
          new DepositService(
            ds!.getRepository(AppointmentDeposit),
            ds!,
            new CommissionLedgerService(ds!),
          ).expireDue(new Date(), org),
      } as unknown as DepositExpiry,
    );
    const day = new Date(Date.now() + 3 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const start = new Date(`${day}T13:00:00Z`); // 10:00 local (UTC-3)
    const input = { serviceId: svc.id, professionalId: 'any', start };

    const results = await Promise.allSettled([
      booking.book(org.id, { ...input, clientId: c1.id }),
      booking.book(org.id, { ...input, clientId: c2.id }),
    ]);

    const ok = results.filter((r) => r.status === 'fulfilled');
    const bad = results.filter((r) => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(bad).toHaveLength(1);
    expect((bad[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      SlotTakenError,
    );
    const saved = await ds
      .getRepository(Appointment)
      .find({ where: { professional: { id: professional.id } } });
    expect(saved).toHaveLength(1);
    expect(saved[0].source).toBe('whatsapp');
    expect(
      (await booking.listSlots(org.id, svc.id, 'any', '2031-05-05')).map(
        (s) => +s.start,
      ),
    ).not.toContain(+start);
  });
});
