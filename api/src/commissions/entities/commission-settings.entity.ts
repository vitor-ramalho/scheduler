import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// Own table (not organizations.settings): RemindersAdminService rewrites that whole jsonb.
@Entity({ name: 'commission_settings' })
export class CommissionSettings {
  @PrimaryColumn('uuid')
  organizationId: string;

  // "Usar comissão": OFF = no ledger writes and the commission routes refuse; history is kept.
  @Column({ default: false })
  enabled: boolean;

  @Column({ default: false })
  includeRetainedDeposit: boolean;

  @UpdateDateColumn()
  updatedAt: Date;
}
