import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { LoyaltyOutboxService } from './loyalty-outbox.service';
import { OsOutboxService } from './os-outbox.service';

@Injectable()
export class OsDeliveryJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OsDeliveryJob.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly outbox: OsOutboxService,
    private readonly loyalty: LoyaltyOutboxService,
  ) {}

  onModuleInit() {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.OS_DELIVERY_DISABLED === 'true'
    ) {
      return;
    }
    const interval = Number(process.env.OS_DELIVERY_INTERVAL_MS) || 30_000;
    // shortcut: in-process interval; rows are claimed with SKIP LOCKED so extra instances are safe. Move to a queue if volume grows.
    this.timer = setInterval(() => void this.tick(), interval);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async tick() {
    if (this.running) return;
    this.running = true;
    // Both Caixa outboxes share this runner; one failing never stops the other.
    try {
      await this.outbox.deliverDue();
    } catch (err) {
      this.logger.error(`OS delivery run failed: ${String(err)}`);
    }
    try {
      await this.loyalty.deliverDue();
    } catch (err) {
      this.logger.error(`Loyalty delivery run failed: ${String(err)}`);
    } finally {
      this.running = false;
    }
  }
}
