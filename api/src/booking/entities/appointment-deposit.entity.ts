import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Appointment } from '../../appointments/entities/appointment.entity';

export const DEPOSIT_STATUSES = [
  'aguardando',
  'pago',
  'expirado',
  'devolvido',
  'retido',
] as const;
export type DepositStatus = (typeof DEPOSIT_STATUSES)[number];

// One per appointment (UNIQUE appointmentId): a booking is never charged twice.
@Entity({ name: 'appointment_deposits' })
export class AppointmentDeposit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({ type: 'uuid' })
  appointmentId: string;

  @OneToOne(() => Appointment, (a) => a.deposit, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'appointmentId' })
  appointment?: Appointment;

  @Column({ type: 'int' })
  amountCents: number;

  @Column({
    type: 'enum',
    enum: DEPOSIT_STATUSES,
    enumName: 'appointment_deposits_status_enum',
    default: 'aguardando',
  })
  status: DepositStatus;

  @Column({ type: 'timestamp' })
  deadlineAt: Date;

  // Snapshot: changing the Pix key later does not change an open booking's QR.
  @Column({ type: 'text' })
  brCode: string;

  @Column({ type: 'int' })
  refundMinNoticeH: number;

  @Column({ type: 'text', nullable: true })
  policyText: string | null;

  @Column({ type: 'timestamp', nullable: true })
  customerReportedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  confirmedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  confirmedByUserId: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  confirmMethod: 'manual' | null;

  @Column({ type: 'timestamp', nullable: true })
  resolvedAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  resolvedByUserId: string | null;

  @Column({ type: 'text', nullable: true })
  resolutionReason: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
