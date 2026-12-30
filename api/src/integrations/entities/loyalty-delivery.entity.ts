import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { OsDeliveryStatus } from './os-delivery.entity';

export type LoyaltyEventType = 'credit' | 'reversal';

// Body of POST /integrations/inbound/loyalty-events (CONTRACT §2, v1.1).
export interface LoyaltyPayload {
  externalRef: string;
  type: LoyaltyEventType;
  occurredAt: string;
  customer: { name: string; phone: string };
  amountCents?: number;
}

@Entity({ name: 'loyalty_deliveries' })
@Unique('UQ_loyalty_deliveries_event', ['appointmentId', 'cycle', 'type'])
export class LoyaltyDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({ type: 'uuid' })
  appointmentId: string;

  // 1 on the first credit; +1 on each credit after a reversal. The reversal shares its credit's cycle.
  @Column({ type: 'int' })
  cycle: number;

  @Column({ type: 'varchar' })
  type: LoyaltyEventType;

  @Column({ type: 'jsonb' })
  payload: LoyaltyPayload;

  @Column({ type: 'varchar', default: 'pending' })
  status: OsDeliveryStatus;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'timestamp', default: () => 'now()' })
  nextAttemptAt: Date;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  // Caixa's answer on 200: credited | reversed | duplicate | ignored (+ reason).
  @Column({ type: 'jsonb', nullable: true })
  result: { status?: string; reason?: string } | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
