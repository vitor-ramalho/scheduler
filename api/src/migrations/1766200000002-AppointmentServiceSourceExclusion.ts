import { MigrationInterface, QueryRunner } from 'typeorm';

export class AppointmentServiceSourceExclusion1766200000002
  implements MigrationInterface
{
  name = 'AppointmentServiceSourceExclusion1766200000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Stop with a clear message BEFORE changing anything: someone has to
    // resolve these by hand, the constraint would reject them anyway.
    const overlaps = (await queryRunner.query(`
      SELECT a."id" AS a, b."id" AS b
      FROM "appointments" a
      JOIN "appointments" b
        ON a."professionalId" = b."professionalId" AND a."id" < b."id"
       AND a."status" <> 'cancelado' AND b."status" <> 'cancelado'
       AND a."startDate" < b."endDate" AND a."endDate" > b."startDate"
    `)) as { a: string; b: string }[];
    if (overlaps.length > 0) {
      throw new Error(
        'Overlapping appointments for the same professional must be fixed before this migration: ' +
          overlaps.map((o) => `${o.a} x ${o.b}`).join(', '),
      );
    }
    const inverted = (await queryRunner.query(
      `SELECT "id" FROM "appointments" WHERE "endDate" < "startDate"`,
    )) as { id: string }[];
    if (inverted.length > 0) {
      throw new Error(
        'Appointments ending before they start must be fixed before this migration: ' +
          inverted.map((i) => i.id).join(', '),
      );
    }

    await queryRunner.query(
      `CREATE TYPE "appointments_source_enum" AS ENUM ('agenda', 'whatsapp')`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD COLUMN "source" "appointments_source_enum" NOT NULL DEFAULT 'agenda'`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD COLUMN "serviceId" uuid`,
    );
    await queryRunner.query(`
      ALTER TABLE "appointments" ADD CONSTRAINT "FK_appointments_service"
      FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_appointments_service" ON "appointments" ("serviceId")`,
    );

    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);
    await queryRunner.query(`
      ALTER TABLE "appointments" ADD CONSTRAINT "EX_appointments_professional_period"
      EXCLUDE USING gist (
        "professionalId" WITH =,
        tsrange("startDate", "endDate") WITH &&
      ) WHERE ("status" <> 'cancelado')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP CONSTRAINT "EX_appointments_professional_period"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_appointments_service"`);
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP CONSTRAINT "FK_appointments_service"`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "serviceId"`,
    );
    await queryRunner.query(`ALTER TABLE "appointments" DROP COLUMN "source"`);
    await queryRunner.query(`DROP TYPE "appointments_source_enum"`);
    // btree_gist stays: dropping an extension could break other objects.
  }
}
