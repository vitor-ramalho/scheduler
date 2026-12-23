import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToOne,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { Client } from '../../clients/entities/client.entity';
import { Professional } from '../../professional/entities/professional.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { Service } from '../../services/entities/service.entity';
import { AppointmentDeposit } from '../../deposits/entities/appointment-deposit.entity';

export const APPOINTMENT_STATUSES = [
  'agendado',
  'confirmado',
  'realizado',
  'faltou',
  'cancelado',
  'aguardando_sinal',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
// The panel never sets aguardando_sinal by hand: only the deposit flow does.
export const PANEL_STATUSES = APPOINTMENT_STATUSES.filter(
  (s) => s !== 'aguardando_sinal',
);

// 'agenda' is shown as "Painel" in the UI.
export const APPOINTMENT_SOURCES = [
  'agenda',
  'whatsapp',
  'link_publico',
] as const;
export type AppointmentSource = (typeof APPOINTMENT_SOURCES)[number];

@Entity({ name: 'appointments' })
export class Appointment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Client, (client) => client.appointments, { eager: true })
  client: Client;

  @ManyToOne(() => Professional, (professional) => professional.appointments)
  professional: Professional;

  @ManyToOne(() => Service, { nullable: true, onDelete: 'SET NULL' })
  service: Service | null;

  @ManyToOne(() => Organization, (organization) => organization.appointments, {
    eager: true,
  })
  organization: Organization;

  @Column({ type: 'timestamp' })
  startDate: Date;

  @Column({ type: 'timestamp' })
  endDate: Date;

  @Column({
    type: 'enum',
    enum: APPOINTMENT_STATUSES,
    enumName: 'appointments_status_enum',
    default: 'agendado',
  })
  status: AppointmentStatus;

  // Never settable through the HTTP DTO: the WhatsApp flow sets it internally.
  @Column({
    type: 'enum',
    enum: APPOINTMENT_SOURCES,
    enumName: 'appointments_source_enum',
    default: 'agenda',
  })
  source: AppointmentSource;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  // Service price (cents) snapshot taken when the appointment becomes `realizado`; null otherwise or unpriced.
  @Column({ type: 'int', nullable: true })
  priceCents: number | null;

  // Bearer secret of the customer's booking page (link bookings only). Never sent to the panel.
  @Exclude()
  @Column({ type: 'varchar', length: 64, nullable: true })
  publicToken: string | null;

  @OneToOne(() => AppointmentDeposit, (d) => d.appointment)
  deposit?: AppointmentDeposit | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
