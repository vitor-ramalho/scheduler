import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';
import { Appointment } from '../../appointments/entities/appointment.entity';

export interface WorkingHours {
  weekday: number; // 0 (Sunday) - 6
  start: string; // HH:mm in the organization timezone
  end: string;
}

@Entity({ name: 'professionals' })
export class Professional {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  // email / phone are unique per organization (partial unique indexes in the
  // ClientsProfessionalsUniquePerOrg migration), not declared here.
  @Column({ type: 'varchar', nullable: true })
  email?: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone?: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  workingHours: WorkingHours[];

  @Column({ default: true })
  onlineVisible: boolean;

  // 'off' = never charge a deposit for this professional.
  @Column({ type: 'varchar', length: 10, default: 'inherit' })
  depositMode: 'inherit' | 'off';

  @ManyToOne(() => Organization, (organization) => organization.professionals)
  organization: Organization;

  @OneToMany(() => Appointment, (appointment) => appointment.professional)
  appointments: Appointment[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
