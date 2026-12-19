import { MigrationInterface, QueryRunner } from 'typeorm';

export class AppointmentStatusNotesAndOrgRole1766100000000
  implements MigrationInterface
{
  name = 'AppointmentStatusNotesAndOrgRole1766100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "appointments_status_enum" AS ENUM ('agendado', 'confirmado', 'realizado', 'faltou', 'cancelado')`,
    );
    // InitialSchema already created status varchar DEFAULT 'SCHEDULED' and notes;
    // convert the old English values to the new enum, unknown -> agendado.
    await queryRunner.query(
      `ALTER TABLE "appointments" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ALTER COLUMN "status" TYPE "appointments_status_enum" USING (
         CASE upper("status")
           WHEN 'CONFIRMED' THEN 'confirmado'
           WHEN 'COMPLETED' THEN 'realizado'
           WHEN 'NO_SHOW' THEN 'faltou'
           WHEN 'CANCELLED' THEN 'cancelado'
           WHEN 'CANCELED' THEN 'cancelado'
           ELSE 'agendado'
         END)::"appointments_status_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ALTER COLUMN "status" SET DEFAULT 'agendado'`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "notes" text`,
    );

    await queryRunner.query(
      `CREATE TYPE "users_orgrole_enum" AS ENUM ('admin', 'staff')`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN "orgRole" "users_orgrole_enum" NOT NULL DEFAULT 'staff'`,
    );
    // The oldest user of each organization is its owner.
    await queryRunner.query(
      `UPDATE "users" SET "orgRole" = 'admin' WHERE "id" IN (
         SELECT DISTINCT ON ("organizationId") "id" FROM "users"
         WHERE "organizationId" IS NOT NULL
         ORDER BY "organizationId", "createdAt" ASC, "id" ASC
       )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "orgRole"`);
    await queryRunner.query(`DROP TYPE "users_orgrole_enum"`);
    // notes stays: InitialSchema owns that column.
    await queryRunner.query(
      `ALTER TABLE "appointments" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ALTER COLUMN "status" TYPE character varying USING (
         CASE "status"::text
           WHEN 'confirmado' THEN 'CONFIRMED'
           WHEN 'realizado' THEN 'COMPLETED'
           WHEN 'faltou' THEN 'NO_SHOW'
           WHEN 'cancelado' THEN 'CANCELLED'
           ELSE 'SCHEDULED'
         END)`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ALTER COLUMN "status" SET DEFAULT 'SCHEDULED'`,
    );
    await queryRunner.query(`DROP TYPE "appointments_status_enum"`);
  }
}
