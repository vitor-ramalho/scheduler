import { EntityManager } from 'typeorm';
import { AuditActorType, AuditLog } from './audit-log.entity';

export interface Actor {
  type: AuditActorType;
  userId?: string | null;
}
export const SYSTEM: Actor = { type: 'system' };
export const CUSTOMER: Actor = { type: 'customer' };
export const user = (userId: string): Actor => ({ type: 'user', userId });

// Takes the caller's EntityManager so the trail commits (or rolls back) with the change it records.
export function audit(
  em: EntityManager,
  organizationId: string,
  actor: Actor,
  action: string,
  entity: { type: string; id: string },
  data?: Record<string, unknown>,
) {
  return em.save(AuditLog, {
    organizationId,
    actorType: actor.type,
    actorUserId: actor.userId ?? null,
    action,
    entityType: entity.type,
    entityId: entity.id,
    data: data ?? null,
  });
}
