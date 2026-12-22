import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type OsDeliveryStatus = 'pending' | 'delivered' | 'failed';

export interface OsPayload {
  externalRef: string;
  client: {
    name: string;
    phone: string;
    email?: string;
    document?: string;
  };
  items: { description: string; quantity: number; unitPrice: number }[];
  scheduledAt: string;
  professionalName: string;
  notes?: string;
}

@Entity({ name: 'os_deliveries' })
export class OsDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({ type: 'uuid', unique: true })
  appointmentId: string;

  @Column({ type: 'jsonb' })
  payload: OsPayload;

  @Column({ type: 'varchar', default: 'pending' })
  status: OsDeliveryStatus;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'timestamp', default: () => 'now()' })
  nextAttemptAt: Date;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'varchar', nullable: true })
  osNumber: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
