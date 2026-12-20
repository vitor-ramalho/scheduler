import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Appointment } from '../../appointments/entities/appointment.entity';

export const REMINDER_CHANNELS = ['email', 'whatsapp'] as const;
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];

export const REMINDER_STATUSES = [
  'enviando',
  'enviado',
  'entregue',
  'lido',
  'falhou',
  'respondido',
] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

@Index('IDX_reminder_log_organization_created', ['organizationId', 'createdAt'])
// kind: `lembrete_<N>h`, `confirmacao` or `optout`.
@Entity({ name: 'reminder_log' })
@Unique('UQ_reminder_log_send', [
  'appointmentId',
  'channel',
  'kind',
  'appointmentStart',
])
export class ReminderLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  appointmentId: string;

  @ManyToOne(() => Appointment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'appointmentId' })
  appointment: Appointment;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({
    type: 'enum',
    enum: REMINDER_CHANNELS,
    enumName: 'reminder_log_channel_enum',
  })
  channel: ReminderChannel;

  @Column()
  kind: string;

  @Column({ type: 'timestamp' })
  appointmentStart: Date;

  @Column({
    type: 'enum',
    enum: REMINDER_STATUSES,
    enumName: 'reminder_log_status_enum',
    default: 'enviando',
  })
  status: ReminderStatus;

  @Column({ type: 'int', default: 1 })
  attempts: number;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Index('IDX_reminder_log_provider_message')
  @Column({ type: 'varchar', nullable: true })
  providerMessageId: string | null;

  @Column({ type: 'varchar', nullable: true })
  response: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
