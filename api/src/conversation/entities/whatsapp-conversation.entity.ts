import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

export type ConversationStep =
  | 'menu'
  | 'service'
  | 'professional'
  | 'day'
  | 'slot'
  | 'name'
  | 'confirm'
  | 'appointments'
  | 'appointment';

// Choices so far; cleared (null) when the conversation is idle.
export interface ConversationState {
  step: ConversationStep;
  page?: number;
  serviceId?: string;
  serviceName?: string;
  professionalId?: string; // a professional id or 'any'
  professionalName?: string;
  date?: string;
  slotIso?: string;
  slotProfessionalId?: string;
  clientId?: string;
  appointmentId?: string;
}

@Entity({ name: 'whatsapp_conversations' })
@Unique('UQ_whatsapp_conversations_org_wa', ['organizationId', 'waId'])
export class WhatsappConversation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  organizationId: string;

  @Column()
  waId: string;

  @Column({ type: 'jsonb', nullable: true })
  state: ConversationState | null;

  @Column({ type: 'varchar', nullable: true })
  lastMessageId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  handoffUntil: Date | null;

  // Set by the store on every handled message (the 30 min idle rule reads it).
  @Column({ type: 'timestamptz', default: () => 'now()' })
  updatedAt: Date;
}
