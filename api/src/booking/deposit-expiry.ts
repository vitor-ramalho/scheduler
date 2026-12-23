import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Appointment } from '../appointments/entities/appointment.entity';
import { DepositService } from '../deposits/deposit.service';
import { BookingNotifier } from './booking-notifier';

const TICK_MS = 60_000;

/** Expires unpaid deposits (frees the slot) and tells the customer. Called lazily and by the job. */
@Injectable()
export class DepositExpiry {
  private readonly logger = new Logger(DepositExpiry.name);

  constructor(
    private readonly deposits: DepositService,
    private readonly notifier: BookingNotifier,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
  ) {}

  async run(organizationId?: string, now = new Date()) {
    const expired = await this.deposits.expireDue(now, organizationId);
    if (expired.length) void this.notify(expired.map((e) => e.appointmentId));
    return expired;
  }

  private async notify(ids: string[]) {
    try {
      const list = await this.appointments.find({
        where: { id: In(ids) },
        relations: ['client', 'professional', 'service', 'organization'],
      });
      for (const a of list) await this.notifier.depositExpired(a);
    } catch (err) {
      this.logger.error(`Expiry notices failed: ${String(err)}`);
    }
  }
}

@Injectable()
export class DepositExpiryJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DepositExpiryJob.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly expiry: DepositExpiry) {}

  onModuleInit() {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.DEPOSIT_EXPIRY_DISABLED === 'true'
    )
      return;
    // shortcut: in-process interval (same as ReminderJob); the UPDATE is idempotent, so replicas are safe.
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.expiry.run();
    } catch (err) {
      this.logger.error(`Deposit expiry failed: ${String(err)}`);
    } finally {
      this.running = false;
    }
  }
}
