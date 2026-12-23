import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const PAYMENT_METHODS = [
  'pix',
  'dinheiro',
  'transferencia',
  'outro',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// A closing only exists once paid (v1: marking paid = closing; no undo).
@Entity({ name: 'commission_closings' })
export class CommissionClosing {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({ type: 'uuid' })
  professionalId: string;

  // Inclusive calendar dates (YYYY-MM-DD) in the clinic time zone.
  @Column({ type: 'date' })
  periodFrom: string;

  @Column({ type: 'date' })
  periodTo: string;

  @Column({ type: 'int' })
  totalCents: number;

  @Column({ type: 'date' })
  paidAt: string;

  @Column({
    type: 'enum',
    enum: PAYMENT_METHODS,
    enumName: 'commission_closings_method_enum',
  })
  paymentMethod: PaymentMethod;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'uuid' })
  paidByUserId: string;

  @CreateDateColumn()
  createdAt: Date;
}
