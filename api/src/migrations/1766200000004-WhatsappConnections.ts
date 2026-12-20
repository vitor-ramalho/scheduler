import { MigrationInterface, QueryRunner } from 'typeorm';

export class WhatsappConnections1766200000004 implements MigrationInterface {
  name = 'WhatsappConnections1766200000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "whatsapp_connections" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "phoneNumberId" character varying NOT NULL,
        "wabaId" character varying NOT NULL,
        "displayPhone" character varying NOT NULL,
        "accessTokenEnc" text NOT NULL,
        "status" character varying NOT NULL DEFAULT 'active',
        "templates" jsonb NOT NULL DEFAULT '{}',
        "templatesCheckedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_whatsapp_connections" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_whatsapp_connections_organization" UNIQUE ("organizationId"),
        CONSTRAINT "UQ_whatsapp_connections_phone_number" UNIQUE ("phoneNumberId"),
        CONSTRAINT "CHK_whatsapp_connections_status" CHECK ("status" IN ('active','disconnected')),
        CONSTRAINT "FK_whatsapp_connections_organization" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "whatsapp_connections"`);
  }
}
