import { MigrationInterface, QueryRunner } from 'typeorm';

export class OsIntegration1766300000001 implements MigrationInterface {
  name = 'OsIntegration1766300000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "organization_integrations" (
        "organizationId" uuid NOT NULL,
        "caixaBaseUrl" character varying NOT NULL,
        "keyEncrypted" text NOT NULL,
        "keyHint" character varying NOT NULL,
        "enabled" boolean NOT NULL DEFAULT true,
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_organization_integrations" PRIMARY KEY ("organizationId"),
        CONSTRAINT "FK_organization_integrations_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "os_deliveries" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "appointmentId" uuid NOT NULL,
        "payload" jsonb NOT NULL,
        "status" character varying NOT NULL DEFAULT 'pending',
        "attempts" integer NOT NULL DEFAULT 0,
        "nextAttemptAt" TIMESTAMP NOT NULL DEFAULT now(),
        "lastError" text,
        "osNumber" character varying,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_os_deliveries" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_os_deliveries_appointment" UNIQUE ("appointmentId"),
        CONSTRAINT "CHK_os_deliveries_status" CHECK ("status" IN ('pending','delivered','failed')),
        CONSTRAINT "FK_os_deliveries_appointment" FOREIGN KEY ("appointmentId")
          REFERENCES "appointments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_os_deliveries_org" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_os_deliveries_due" ON "os_deliveries" ("status", "nextAttemptAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_os_deliveries_org_created" ON "os_deliveries" ("organizationId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "os_deliveries"`);
    await queryRunner.query(`DROP TABLE "organization_integrations"`);
  }
}
