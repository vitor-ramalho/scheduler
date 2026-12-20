import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProfessionalWorkingHoursAndServices1766200000001
  implements MigrationInterface
{
  name = 'ProfessionalWorkingHoursAndServices1766200000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "professionals" ADD COLUMN "workingHours" jsonb NOT NULL DEFAULT '[]'`,
    );

    await queryRunner.query(`
      CREATE TABLE "services" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying NOT NULL,
        "durationMin" integer NOT NULL,
        "active" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "organizationId" uuid NOT NULL,
        CONSTRAINT "PK_services" PRIMARY KEY ("id"),
        CONSTRAINT "FK_services_organization" FOREIGN KEY ("organizationId")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_services_organization" ON "services" ("organizationId")`,
    );
    await queryRunner.query(`
      CREATE TABLE "service_professionals" (
        "serviceId" uuid NOT NULL,
        "professionalId" uuid NOT NULL,
        CONSTRAINT "PK_service_professionals" PRIMARY KEY ("serviceId", "professionalId"),
        CONSTRAINT "FK_service_professionals_service" FOREIGN KEY ("serviceId")
          REFERENCES "services"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_service_professionals_professional" FOREIGN KEY ("professionalId")
          REFERENCES "professionals"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_service_professionals_professional" ON "service_professionals" ("professionalId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "service_professionals"`);
    await queryRunner.query(`DROP TABLE "services"`);
    await queryRunner.query(
      `ALTER TABLE "professionals" DROP COLUMN "workingHours"`,
    );
  }
}
