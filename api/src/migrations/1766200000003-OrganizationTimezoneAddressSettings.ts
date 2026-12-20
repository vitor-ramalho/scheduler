import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrganizationTimezoneAddressSettings1766200000003
  implements MigrationInterface
{
  name = 'OrganizationTimezoneAddressSettings1766200000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "organizations"
        ADD COLUMN "timezone" character varying NOT NULL DEFAULT 'America/Sao_Paulo',
        ADD COLUMN "address" character varying,
        ADD COLUMN "settings" jsonb NOT NULL DEFAULT '{"reminders":{"email":true,"whatsapp":false,"leadHours":[24]},"whatsappBooking":false}'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "organizations"
        DROP COLUMN "timezone",
        DROP COLUMN "address",
        DROP COLUMN "settings"
    `);
  }
}
