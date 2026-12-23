import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'commission_rules' })
export class CommissionRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({ type: 'uuid', unique: true })
  professionalId: string;

  @Column({ default: false })
  enabled: boolean;

  // Basis points: 40.00% = 4000.
  @Column({ type: 'int', default: 0 })
  defaultBps: number;

  @UpdateDateColumn()
  updatedAt: Date;
}
