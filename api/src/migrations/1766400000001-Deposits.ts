import { MigrationInterface, QueryRunner } from 'typeorm';

export class Deposits1766400000001 implements MigrationInterface {
  name = 'Deposits1766400000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "appointment_deposits_status_enum" AS ENUM ('aguardando', 'pago', 'expirado', 'devolvido', 'retido')`,
    );
    // Only the business's own Pix key is stored; nothing about the customer's payment.
    await queryRunner.query(`
      CREATE TABLE "appointment_deposits" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "appointmentId" uuid NOT NULL,
        "amountCents" integer NOT NULL CHECK ("amountCents" > 0),
        "status" "appointment_deposits_status_enum" NOT NULL DEFAULT 'aguardando',
        "deadlineAt" TIMESTAMP NOT NULL,
        "brCode" text NOT NULL,
        "refundMinNoticeH" integer NOT NULL,
        "policyText" text,
        "customerReportedAt" TIMESTAMP,
        "confirmedAt" TIMESTAMP,
        "confirmedByUserId" uuid,
        "confirmMethod" varchar(20),
        "resolvedAt" TIMESTAMP,
        "resolvedByUserId" uuid,
        "resolutionReason" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_appointment_deposits" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_appointment_deposits_appointment" UNIQUE ("appointmentId"),
        CONSTRAINT "FK_appointment_deposits_appointment" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_appointment_deposits_organization" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_appointment_deposits_org_status" ON "appointment_deposits" ("organizationId", "status")`,
    );
    await queryRunner.query(`
      ALTER TABLE "organizations"
        ADD COLUMN "pixKeyType" varchar(10),
        ADD COLUMN "pixKey" varchar(77),
        ADD COLUMN "pixMerchantName" varchar(25),
        ADD COLUMN "pixCity" varchar(15)
    `);
    await queryRunner.query(
      `ALTER TABLE "services" ADD COLUMN "deposit" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "professionals" ADD COLUMN "depositMode" varchar(10) NOT NULL DEFAULT 'inherit'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "professionals" DROP COLUMN "depositMode"`,
    );
    await queryRunner.query(`ALTER TABLE "services" DROP COLUMN "deposit"`);
    await queryRunner.query(`
      ALTER TABLE "organizations"
        DROP COLUMN "pixKeyType", DROP COLUMN "pixKey",
        DROP COLUMN "pixMerchantName", DROP COLUMN "pixCity"
    `);
    await queryRunner.query(`DROP TABLE "appointment_deposits"`);
    await queryRunner.query(`DROP TYPE "appointment_deposits_status_enum"`);
  }
}
