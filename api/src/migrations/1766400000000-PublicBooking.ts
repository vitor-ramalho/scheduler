import { MigrationInterface, QueryRunner } from 'typeorm';

export class PublicBooking1766400000000 implements MigrationInterface {
  name = 'PublicBooking1766400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // New enum values cannot be used in this same transaction (PG rule), so nothing below references them.
    await queryRunner.query(
      `ALTER TYPE "appointments_source_enum" ADD VALUE IF NOT EXISTS 'link_publico'`,
    );
    await queryRunner.query(
      `ALTER TYPE "appointments_status_enum" ADD VALUE IF NOT EXISTS 'aguardando_sinal'`,
    );
    await queryRunner.query(
      `ALTER TYPE "clients_whatsappconsentsource_enum" ADD VALUE IF NOT EXISTS 'link_publico'`,
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" ADD COLUMN "publicToken" varchar(64)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_appointments_public_token" ON "appointments" ("publicToken")`,
    );
    // Only link bookings carry a publicToken: same phone (client) + same start is a duplicate.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_appointments_public_client_start" ON "appointments" ("clientId", "startDate")
      WHERE "publicToken" IS NOT NULL AND "status" <> 'cancelado'
    `);
    await queryRunner.query(
      `ALTER TABLE "services" ADD COLUMN "onlineVisible" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `ALTER TABLE "services" ADD COLUMN "hidePrice" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "professionals" ADD COLUMN "onlineVisible" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "professionals" DROP COLUMN "onlineVisible"`,
    );
    await queryRunner.query(`ALTER TABLE "services" DROP COLUMN "hidePrice"`);
    await queryRunner.query(
      `ALTER TABLE "services" DROP COLUMN "onlineVisible"`,
    );
    await queryRunner.query(`DROP INDEX "UQ_appointments_public_client_start"`);
    await queryRunner.query(`DROP INDEX "UQ_appointments_public_token"`);
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP COLUMN "publicToken"`,
    );
    // Enum values cannot be dropped: map them back, then recreate each type without them.
    await this.shrinkEnum(
      queryRunner,
      'appointments',
      'source',
      'appointments_source_enum',
      ['agenda', 'whatsapp'],
      `CASE WHEN "source"::text = 'link_publico' THEN 'agenda' ELSE "source"::text END`,
      'agenda',
    );
    await queryRunner.query(
      `ALTER TABLE "appointments" DROP CONSTRAINT "EX_appointments_professional_period"`,
    );
    await this.shrinkEnum(
      queryRunner,
      'appointments',
      'status',
      'appointments_status_enum',
      ['agendado', 'confirmado', 'realizado', 'faltou', 'cancelado'],
      `CASE WHEN "status"::text = 'aguardando_sinal' THEN 'cancelado' ELSE "status"::text END`,
      'agendado',
    );
    await queryRunner.query(`
      ALTER TABLE "appointments" ADD CONSTRAINT "EX_appointments_professional_period"
      EXCLUDE USING gist ("professionalId" WITH =, tsrange("startDate", "endDate") WITH &&)
      WHERE ("status" <> 'cancelado')
    `);
    await this.shrinkEnum(
      queryRunner,
      'clients',
      'whatsappConsentSource',
      'clients_whatsappconsentsource_enum',
      ['recepcao', 'whatsapp'],
      `CASE WHEN "whatsappConsentSource"::text = 'link_publico' THEN 'recepcao' ELSE "whatsappConsentSource"::text END`,
      null,
    );
  }

  private async shrinkEnum(
    q: QueryRunner,
    table: string,
    column: string,
    type: string,
    values: string[],
    mapping: string,
    defaultValue: string | null,
  ) {
    await q.query(
      `ALTER TABLE "${table}" ALTER COLUMN "${column}" DROP DEFAULT`,
    );
    await q.query(`ALTER TYPE "${type}" RENAME TO "${type}_old"`);
    await q.query(
      `CREATE TYPE "${type}" AS ENUM (${values.map((v) => `'${v}'`).join(', ')})`,
    );
    await q.query(
      `ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE "${type}" USING (${mapping})::"${type}"`,
    );
    if (defaultValue) {
      await q.query(
        `ALTER TABLE "${table}" ALTER COLUMN "${column}" SET DEFAULT '${defaultValue}'`,
      );
    }
    await q.query(`DROP TYPE "${type}_old"`);
  }
}
