import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Client } from '../../clients/entities/client.entity';
import { Professional } from '../../professional/entities/professional.entity';
import { Appointment } from '../../appointments/entities/appointment.entity';

export interface OrganizationSettings {
  reminders: { email: boolean; whatsapp: boolean; leadHours: number[] };
  whatsappBooking: boolean;
}

@Entity({ name: 'organizations' })
export class Organization {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ unique: true })
  slug: string;

  @Column({ nullable: true })
  identifier?: string;

  @Column({ nullable: true })
  phone?: string;

  @Column({ nullable: true })
  email?: string;

  @Column({ default: false })
  enabled: boolean;

  // IANA name; the working hours and every date shown to people use it.
  @Column({ default: 'America/Sao_Paulo' })
  timezone: string;

  @Column({ type: 'varchar', nullable: true })
  address?: string | null;

  @Column({
    type: 'jsonb',
    default: () =>
      `'{"reminders":{"email":true,"whatsapp":false,"leadHours":[24]},"whatsappBooking":false}'`,
  })
  settings: OrganizationSettings;

  @OneToMany(() => User, (user) => user.organization)
  users: User[];

  @OneToMany(() => Client, (client) => client.organization)
  clients: Client[];

  @OneToMany(() => Professional, (professional) => professional.organization)
  professionals: Professional[];

  @OneToMany(() => Appointment, (appointment) => appointment.organization)
  appointments: Appointment[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
