import {
  BeforeInsert,
  BeforeUpdate,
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

export interface BookingSettings {
  publicEnabled: boolean;
  minNoticeMin: number;
  maxDays: number;
  bufferMin: number;
  cancelMinNoticeH: number;
  color: string | null;
  logoUrl: string | null;
  description: string | null;
}

export interface DepositSettings {
  enabled: boolean;
  kind: 'fixed' | 'percent';
  value: number; // cents when fixed, 1-100 when percent
  deadlineMin: number;
  onlyNewClients: boolean;
  refundMinNoticeH: number;
  policyText: string | null;
}

export interface OrganizationSettings {
  reminders: { email: boolean; whatsapp: boolean; leadHours: number[] };
  whatsappBooking: boolean;
  // absent on older rows: read through bookingSettings() / depositSettings()
  booking?: Partial<BookingSettings>;
  deposit?: Partial<DepositSettings>;
}

// Same defaults the WhatsApp bot always used (2 h notice, 14 days), so it keeps behaving the same.
export const DEFAULT_BOOKING: BookingSettings = {
  publicEnabled: false,
  minNoticeMin: 120,
  maxDays: 14,
  bufferMin: 0,
  cancelMinNoticeH: 2,
  color: null,
  logoUrl: null,
  description: null,
};

export const DEFAULT_DEPOSIT: DepositSettings = {
  enabled: false,
  kind: 'fixed',
  value: 0,
  deadlineMin: 15,
  onlyNewClients: false,
  refundMinNoticeH: 24,
  policyText: null,
};

export const bookingSettings = (o: Pick<Organization, 'settings'>) => ({
  ...DEFAULT_BOOKING,
  ...o.settings?.booking,
});
export const depositSettings = (o: Pick<Organization, 'settings'>) => ({
  ...DEFAULT_DEPOSIT,
  ...o.settings?.deposit,
});

export const PIX_KEY_TYPES = [
  'cpf',
  'cnpj',
  'email',
  'telefone',
  'evp',
] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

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

  // First time the org was enabled: tells pending (never approved) from suspended (disabled later).
  @Column({ type: 'timestamp', nullable: true })
  approvedAt: Date | null;

  // Every save() path (old backoffice, organizations, seeds, internal admin) records the first approval.
  @BeforeInsert()
  @BeforeUpdate()
  stampApproval() {
    if (this.enabled && !this.approvedAt) this.approvedAt = new Date();
  }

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

  // The business's own Pix key (the money goes straight to it). Never the customer's data.
  @Column({ type: 'varchar', length: 10, nullable: true })
  pixKeyType?: PixKeyType | null;

  @Column({ type: 'varchar', length: 77, nullable: true })
  pixKey?: string | null;

  @Column({ type: 'varchar', length: 25, nullable: true })
  pixMerchantName?: string | null;

  @Column({ type: 'varchar', length: 15, nullable: true })
  pixCity?: string | null;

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
