import { MigrationInterface, QueryRunner } from 'typeorm';

export class Commissions1768300000000 implements MigrationInterface {
  name = 'Commissions1768300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "commission_settings" (
        "organizationId" uuid NOT NULL,
        "includeRetainedDeposit" boolean NOT NULL DEFAULT false,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_commission_settings" PRIMARY KEY ("organizationId"),
        CONSTRAINT "FK_commission_settings_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "commission_rules" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "professionalId" uuid NOT NULL,
        "enabled" boolean NOT NULL DEFAULT false,
        "defaultBps" integer NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_commission_rules" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_commission_rules_professional" UNIQUE ("professionalId"),
        CONSTRAINT "CHK_commission_rules_bps" CHECK ("defaultBps" BETWEEN 0 AND 10000),
        CONSTRAINT "FK_commission_rules_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_commission_rules_professional" FOREIGN KEY ("professionalId")
          REFERENCES "professionals"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "commission_service_rates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "professionalId" uuid NOT NULL,
        "serviceId" uuid NOT NULL,
        "bps" integer NOT NULL,
        CONSTRAINT "PK_commission_service_rates" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_commission_service_rates" UNIQUE ("professionalId", "serviceId"),
        CONSTRAINT "CHK_commission_service_rates_bps" CHECK ("bps" BETWEEN 0 AND 10000),
        CONSTRAINT "FK_commission_service_rates_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_commission_service_rates_professional" FOREIGN KEY ("professionalId")
          REFERENCES "professionals"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_commission_service_rates_service" FOREIGN KEY ("serviceId")
          REFERENCES "services"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE TYPE "commission_closings_method_enum" AS ENUM ('pix', 'dinheiro', 'transferencia', 'outro')`,
    );
    // paidByUserId has no FK on purpose: the audit trail outlives a removed user.
    await queryRunner.query(`
      CREATE TABLE "commission_closings" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "professionalId" uuid NOT NULL,
        "periodFrom" date NOT NULL,
        "periodTo" date NOT NULL,
        "totalCents" integer NOT NULL,
        "paidAt" date NOT NULL,
        "paymentMethod" "commission_closings_method_enum" NOT NULL,
        "note" text,
        "paidByUserId" uuid NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_commission_closings" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_commission_closings_period" CHECK ("periodFrom" <= "periodTo"),
        CONSTRAINT "FK_commission_closings_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_commission_closings_professional" FOREIGN KEY ("professionalId")
          REFERENCES "professionals"("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_commission_closings_org_prof" ON "commission_closings" ("organizationId", "professionalId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE TYPE "commission_entries_kind_enum" AS ENUM ('servico', 'estorno', 'ajuste', 'sinal_retido')`,
    );
    await queryRunner.query(`
      CREATE TABLE "commission_entries" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "professionalId" uuid NOT NULL,
        "appointmentId" uuid,
        "serviceId" uuid,
        "serviceName" character varying,
        "kind" "commission_entries_kind_enum" NOT NULL,
        "baseCents" integer NOT NULL,
        "bps" integer NOT NULL,
        "amountCents" integer NOT NULL,
        "occurredAt" TIMESTAMP NOT NULL,
        "reason" text,
        "reversalOfId" uuid,
        "reversedAt" TIMESTAMP,
        "closingId" uuid,
        "createdByUserId" uuid,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_commission_entries" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_commission_entries_reversal" UNIQUE ("reversalOfId"),
        CONSTRAINT "CHK_commission_entries_adjustment" CHECK (
          "kind" <> 'ajuste' OR ("reason" IS NOT NULL AND "appointmentId" IS NULL AND "amountCents" <> 0)),
        CONSTRAINT "CHK_commission_entries_reversal" CHECK (("kind" = 'estorno') = ("reversalOfId" IS NOT NULL)),
        CONSTRAINT "FK_commission_entries_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_commission_entries_professional" FOREIGN KEY ("professionalId")
          REFERENCES "professionals"("id"),
        CONSTRAINT "FK_commission_entries_appointment" FOREIGN KEY ("appointmentId")
          REFERENCES "appointments"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_commission_entries_reversal" FOREIGN KEY ("reversalOfId")
          REFERENCES "commission_entries"("id"),
        CONSTRAINT "FK_commission_entries_closing" FOREIGN KEY ("closingId")
          REFERENCES "commission_closings"("id")
      )
    `);
    // Idempotency: one live entry per appointment and kind.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_commission_entries_live" ON "commission_entries" ("appointmentId", "kind")
       WHERE "kind" IN ('servico', 'sinal_retido') AND "reversedAt" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_commission_entries_open" ON "commission_entries" ("organizationId", "professionalId", "occurredAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_commission_entries_closing" ON "commission_entries" ("closingId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "commission_entries"`);
    await queryRunner.query(`DROP TYPE "commission_entries_kind_enum"`);
    await queryRunner.query(`DROP TABLE "commission_closings"`);
    await queryRunner.query(`DROP TYPE "commission_closings_method_enum"`);
    await queryRunner.query(`DROP TABLE "commission_service_rates"`);
    await queryRunner.query(`DROP TABLE "commission_rules"`);
    await queryRunner.query(`DROP TABLE "commission_settings"`);
  }
}
