import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  ManyToMany,
  JoinTable,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';
import { Professional } from '../../professional/entities/professional.entity';

export interface ServiceDepositOverride {
  enabled: boolean;
  kind?: 'fixed' | 'percent';
  value?: number; // cents when fixed, 1-100 when percent
}

@Entity({ name: 'services' })
export class Service {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ type: 'int' })
  durationMin: number;

  // Reais; nullable = not priced. numeric comes back as string from pg, hence the transformer.
  @Column({
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: {
      to: (v: number | null | undefined) => v,
      from: (v: string | null) => (v === null ? null : Number(v)),
    },
  })
  price: number | null;

  @Column({ default: true })
  active: boolean;

  // Shown on self-service channels (public link and WhatsApp bot).
  @Column({ default: true })
  onlineVisible: boolean;

  @Column({ default: false })
  hidePrice: boolean;

  // null = follow the organization's deposit rule.
  @Column({ type: 'jsonb', nullable: true })
  deposit: ServiceDepositOverride | null;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  organization: Organization;

  @ManyToMany(() => Professional)
  @JoinTable({
    name: 'service_professionals',
    joinColumn: { name: 'serviceId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'professionalId', referencedColumnName: 'id' },
  })
  professionals: Professional[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
