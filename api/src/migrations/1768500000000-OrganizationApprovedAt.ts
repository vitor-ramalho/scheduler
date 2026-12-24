import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tells "never approved" (pending) apart from "disabled after approval" (suspended) for the internal admin API.
 * Backfill: orgs enabled today count as approved at createdAt. Orgs disabled today stay NULL (= pending): there
 * is no record of a past approval, and approving one again is harmless. Idempotent and non-destructive.
 */
export class OrganizationApprovedAt1768500000000 implements MigrationInterface {
  name = 'OrganizationApprovedAt1768500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP`,
    );
    await q.query(
      `UPDATE "organizations" SET "approvedAt" = "createdAt" WHERE "enabled" = true AND "approvedAt" IS NULL`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "organizations" DROP COLUMN IF EXISTS "approvedAt"`,
    );
  }
}
