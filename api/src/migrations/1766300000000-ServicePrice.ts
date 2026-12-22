import { MigrationInterface, QueryRunner } from 'typeorm';

export class ServicePrice1766300000000 implements MigrationInterface {
  name = 'ServicePrice1766300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "services" ADD "price" numeric(12,2)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "services" DROP COLUMN "price"`);
  }
}
