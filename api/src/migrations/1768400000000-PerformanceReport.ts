import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Commission becomes optional (org switch, OFF by default for every org) and appointments keep a price
 * snapshot for the always-on "Atendimentos por profissional" report.
 * Backfill approximation: existing `realizado` rows get the service's CURRENT price (no history existed).
 */
export class PerformanceReport1768400000000 implements MigrationInterface {
  name = 'PerformanceReport1768400000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "commission_settings" ADD "enabled" boolean NOT NULL DEFAULT false`,
    );
    await q.query(`ALTER TABLE "appointments" ADD "priceCents" integer`);
    await q.query(
      `UPDATE "appointments" a SET "priceCents" = ROUND(s."price" * 100)::int
         FROM "services" s
        WHERE s."id" = a."serviceId" AND a."status" = 'realizado' AND s."price" IS NOT NULL`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "appointments" DROP COLUMN "priceCents"`);
    await q.query(`ALTER TABLE "commission_settings" DROP COLUMN "enabled"`);
  }
}
