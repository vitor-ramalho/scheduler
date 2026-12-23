import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  CreateDateColumn,
  JoinColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';
import { Appointment } from '../../appointments/entities/appointment.entity';

export const WHATSAPP_CONSENT_SOURCES = [
  'recepcao',
  'whatsapp',
  'link_publico',
] as const;
export type WhatsappConsentSource = (typeof WHATSAPP_CONSENT_SOURCES)[number];

@Entity({ name: 'clients' })
export class Client {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  // phone / email / identifier are unique per organization (unique indexes in
  // the ClientsProfessionalsUniquePerOrg migration), not declared here.
  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  @Column()
  phone: string;

  @Column({ type: 'varchar', unique: true, nullable: true })
  identifier?: string | null;

  @Column({ type: 'varchar', nullable: true })
  waId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  whatsappConsentAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  whatsappConsentByUserId: string | null;

  // Read-only join on the same column, only to show who registered the consent.
  // No FK constraint in the DB (kept off to avoid a migration).
  @ManyToOne(() => User, { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'whatsappConsentByUserId' })
  whatsappConsentBy?: User | null;

  @Column({
    type: 'enum',
    enum: WHATSAPP_CONSENT_SOURCES,
    enumName: 'clients_whatsappconsentsource_enum',
    nullable: true,
  })
  whatsappConsentSource: WhatsappConsentSource | null;

  @Column({ type: 'timestamp', nullable: true })
  whatsappOptOutAt: Date | null;

  @ManyToOne(() => Organization, (organization) => organization.clients)
  organization: Organization;

  @OneToMany(() => Appointment, (appointment) => appointment.client)
  appointments: Appointment[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
