import { Exclude } from 'class-transformer';
import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'organization_integrations' })
export class OrganizationIntegration {
  @PrimaryColumn({ type: 'uuid' })
  organizationId: string;

  // Includes the /api prefix, e.g. http://localhost:3010/api
  @Column()
  caixaBaseUrl: string;

  // AES-256-GCM blob (token-crypto.ts); never serialized.
  @Exclude()
  @Column({ type: 'text' })
  keyEncrypted: string;

  // Masked display form ("sk_live_ab12…"), safe to return.
  @Column()
  keyHint: string;

  // OS sending (service-orders).
  @Column({ default: true })
  enabled: boolean;

  // Loyalty events (loyalty-events); independent of `enabled`, opt-in.
  @Column({ default: false })
  loyaltyEnabled: boolean;

  @UpdateDateColumn()
  updatedAt: Date;
}
