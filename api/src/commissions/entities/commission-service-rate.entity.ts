import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'commission_service_rates' })
export class CommissionServiceRate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column({ type: 'uuid' })
  professionalId: string;

  @Column({ type: 'uuid' })
  serviceId: string;

  @Column({ type: 'int' })
  bps: number;
}
