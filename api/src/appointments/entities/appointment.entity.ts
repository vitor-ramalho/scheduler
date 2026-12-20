import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
} from 'typeorm';
import { Client } from '../../clients/entities/client.entity';
import { Professional } from '../../professional/entities/professional.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { Service } from '../../services/entities/service.entity';

export const APPOINTMENT_STATUSES = [
  'agendado',
  'confirmado',
  'realizado',
  'faltou',
  'cancelado',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_SOURCES = ['agenda', 'whatsapp'] as const;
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

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
