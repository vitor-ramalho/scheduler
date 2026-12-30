import { MigrationInterface, QueryRunner } from 'typeorm';

/** Loyalty events to the softV Caixa (CONTRACT fidelidade §2 v1.1): opt-in toggle + outbox. Additive only. */
export class LoyaltyDeliveries1768600000000 implements MigrationInterface {
  name = 'LoyaltyDeliveries1768600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "organization_integrations" ADD COLUMN IF NOT EXISTS "loyaltyEnabled" boolean NOT NULL DEFAULT false`,
    );
    await q.query(`
      CREATE TABLE IF NOT EXISTS "loyalty_deliveries" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "appointmentId" uuid NOT NULL,
        "cycle" integer NOT NULL,
        "type" character varying NOT NULL,
        "payload" jsonb NOT NULL,
        "status" character varying NOT NULL DEFAULT 'pending',
        "attempts" integer NOT NULL DEFAULT 0,
        "nextAttemptAt" TIMESTAMP NOT NULL DEFAULT now(),
        "lastError" text,
        "result" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_loyalty_deliveries" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_loyalty_deliveries_event" UNIQUE ("appointmentId", "cycle", "type"),
        CONSTRAINT "CHK_loyalty_deliveries_type" CHECK ("type" IN ('credit','reversal')),
        CONSTRAINT "CHK_loyalty_deliveries_status" CHECK ("status" IN ('pending','delivered','failed')),
        CONSTRAINT "FK_loyalty_deliveries_appointment" FOREIGN KEY ("appointmentId")
          REFERENCES "appointments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_loyalty_deliveries_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_loyalty_deliveries_due" ON "loyalty_deliveries" ("status", "nextAttemptAt")`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "loyalty_deliveries"`);
    await q.query(
      `ALTER TABLE "organization_integrations" DROP COLUMN IF EXISTS "loyaltyEnabled"`,
    );
  }
}
