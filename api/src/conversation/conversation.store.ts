import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { WhatsappConversation } from './entities/whatsapp-conversation.entity';

// One conversation per (clinic, waId). The row is locked (SELECT ... FOR UPDATE)
// for the whole turn, so two quick messages from one person never interleave.
@Injectable()
export class ConversationStore {
  constructor(private readonly ds: DataSource) {}

  withConversation<T>(
    organizationId: string,
    waId: string,
    fn: (conversation: WhatsappConversation) => Promise<T>,
  ): Promise<T> {
    return this.ds.transaction(async (em) => {
      // ON CONFLICT DO NOTHING: a concurrent first message creates it only once.
      await em
        .createQueryBuilder()
        .insert()
        .into(WhatsappConversation)
        .values({ organizationId, waId })
        .orIgnore()
        .execute();
      const conversation = await em
        .getRepository(WhatsappConversation)
        .createQueryBuilder('c')
        .setLock('pessimistic_write')
        .where('c."organizationId" = :organizationId AND c."waId" = :waId', {
          organizationId,
          waId,
        })
        .getOneOrFail();
      const result = await fn(conversation);
      conversation.updatedAt = new Date();
      await em.save(conversation);
      return result;
    });
  }
}
