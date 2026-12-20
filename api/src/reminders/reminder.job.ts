import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ReminderService } from './reminder.service';

const TICK_MS = 60_000;

@Injectable()
export class ReminderJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderJob.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly reminders: ReminderService) {}

  onModuleInit() {
    if (
      process.env.NODE_ENV === 'test' ||
      process.env.REMINDERS_DISABLED === 'true'
    ) {
      return;
    }
    // shortcut: in-process interval; idempotency comes from reminder_log UNIQUE. Move to a queue if runs get slow or need scheduling guarantees.
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // Skips the tick while the previous run is still going.
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.reminders.runOnce();
    } catch (err) {
      this.logger.error(`Reminder run failed: ${String(err)}`);
    } finally {
      this.running = false;
    }
  }
}
