import { MigrationInterface, QueryRunner } from 'typeorm';

export class WhatsappConversations1766200000006 implements MigrationInterface {
  name = 'WhatsappConversations1766200000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "whatsapp_conversations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "waId" character varying NOT NULL,
        "state" jsonb,
        "lastMessageId" character varying,
        "handoffUntil" TIMESTAMP WITH TIME ZONE,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_whatsapp_conversations" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_whatsapp_conversations_org_wa" UNIQUE ("organizationId", "waId"),
        CONSTRAINT "FK_whatsapp_conversations_organization" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "whatsapp_conversations"`);
  }
}
