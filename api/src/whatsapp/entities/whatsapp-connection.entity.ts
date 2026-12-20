import { Exclude } from 'class-transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';

export type WhatsappConnectionStatus = 'active' | 'disconnected';

export interface TemplateState {
  status: string; // PENDING | APPROVED | REJECTED | ... | ERROR (creation failed)
  id?: string;
  reason?: string;
}

@Entity({ name: 'whatsapp_connections' })
export class WhatsappConnection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', unique: true })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organizationId' })
  organization: Organization;

  @Column({ unique: true })
  phoneNumberId: string;

  @Column()
  wabaId: string;

  @Column()
  displayPhone: string;

  // AES-256-GCM blob (see token-crypto.ts); never serialized.
  @Exclude()
  @Column({ type: 'text' })
  accessTokenEnc: string;

  @Column({ type: 'varchar', default: 'active' })
  status: WhatsappConnectionStatus;

  @Column({ type: 'jsonb', default: () => `'{}'` })
  templates: Record<string, TemplateState>;

  @Column({ type: 'timestamp', nullable: true })
  templatesCheckedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
