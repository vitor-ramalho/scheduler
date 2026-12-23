import { MigrationInterface, QueryRunner } from 'typeorm';

export class AuditLog1766400000002 implements MigrationInterface {
  name = 'AuditLog1766400000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Append-only. No FK on organizationId: the trail must survive the rows it describes.
    await queryRunner.query(`
      CREATE TABLE "audit_log" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organizationId" uuid NOT NULL,
        "actorType" varchar(10) NOT NULL,
        "actorUserId" uuid,
        "action" varchar(60) NOT NULL,
        "entityType" varchar(30) NOT NULL,
        "entityId" uuid NOT NULL,
        "data" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_log" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_log_org_created" ON "audit_log" ("organizationId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_log_entity" ON "audit_log" ("entityId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_log"`);
  }
}
