import { MigrationInterface, QueryRunner } from 'typeorm';

export class ReminderLog1766200000005 implements MigrationInterface {
  name = 'ReminderLog1766200000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "reminder_log_channel_enum" AS ENUM ('email', 'whatsapp')`,
    );
    await queryRunner.query(
      `CREATE TYPE "reminder_log_status_enum" AS ENUM ('enviando', 'enviado', 'entregue', 'lido', 'falhou', 'respondido')`,
    );
    await queryRunner.query(`
      CREATE TABLE "reminder_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "appointmentId" uuid NOT NULL,
        "organizationId" uuid NOT NULL,
        "channel" "reminder_log_channel_enum" NOT NULL,
        "kind" character varying NOT NULL,
        "appointmentStart" TIMESTAMP NOT NULL,
        "status" "reminder_log_status_enum" NOT NULL DEFAULT 'enviando',
        "attempts" integer NOT NULL DEFAULT 1,
        "error" text,
        "providerMessageId" character varying,
        "response" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reminder_log" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_reminder_log_send" UNIQUE ("appointmentId", "channel", "kind", "appointmentStart"),
        CONSTRAINT "FK_reminder_log_appointment" FOREIGN KEY ("appointmentId")
          REFERENCES "appointments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_reminder_log_organization" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_reminder_log_provider_message" ON "reminder_log" ("providerMessageId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_reminder_log_organization_created" ON "reminder_log" ("organizationId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "reminder_log"`);
    await queryRunner.query(`DROP TYPE "reminder_log_status_enum"`);
    await queryRunner.query(`DROP TYPE "reminder_log_channel_enum"`);
  }
}
