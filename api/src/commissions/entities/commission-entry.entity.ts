import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const COMMISSION_ENTRY_KINDS = [
  'servico',
  'estorno',
  'ajuste',
  'sinal_retido',
] as const;
export type CommissionEntryKind = (typeof COMMISSION_ENTRY_KINDS)[number];

// Append-only ledger: amounts never change; only reversedAt / closingId are set later.
@Entity({ name: 'commission_entries' })
export class CommissionEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({ type: 'uuid' })
  professionalId: string;

  // SET NULL on delete: the ledger never blocks deleting client data (LGPD).
  @Column({ type: 'uuid', nullable: true })
  appointmentId: string | null;

  @Column({ type: 'uuid', nullable: true })
  serviceId: string | null;

  @Column({ type: 'varchar', nullable: true })
  serviceName: string | null;

  @Column({
    type: 'enum',
    enum: COMMISSION_ENTRY_KINDS,
    enumName: 'commission_entries_kind_enum',
  })
  kind: CommissionEntryKind;

  @Column({ type: 'int' })
  baseCents: number;

  @Column({ type: 'int' })
  bps: number;

  @Column({ type: 'int' })
  amountCents: number;

  @Column({ type: 'timestamp' })
  occurredAt: Date;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'uuid', nullable: true })
  reversalOfId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  reversedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  closingId: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdByUserId: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
