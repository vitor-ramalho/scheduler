import { MigrationInterface, QueryRunner } from 'typeorm';

// Unique columns that were global become unique per organization.
const SCOPES: { table: string; column: string; partial: boolean }[] = [
  { table: 'clients', column: 'phone', partial: false },
  { table: 'clients', column: 'email', partial: true },
  { table: 'clients', column: 'identifier', partial: true },
  { table: 'professionals', column: 'phone', partial: true },
  { table: 'professionals', column: 'email', partial: true },
];

const indexName = (table: string, column: string) =>
  `UQ_${table}_org_${column}`;

export class ClientsProfessionalsUniquePerOrg1766200000000
  implements MigrationInterface
{
  name = 'ClientsProfessionalsUniquePerOrg1766200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The old global rules were weaker or stronger depending on the database
    // history, so check what would break instead of failing on the new index.
    for (const { table, column } of SCOPES) {
      const dupes = (await queryRunner.query(
        `SELECT "organizationId", "${column}" AS value FROM "${table}"
         WHERE "${column}" IS NOT NULL
         GROUP BY "organizationId", "${column}" HAVING count(*) > 1`,
      )) as { organizationId: string; value: string }[];
      if (dupes.length > 0) {
        throw new Error(
          `Cannot make ${table}.${column} unique per organization; duplicates: ` +
            dupes.map((d) => `${d.organizationId}/${d.value}`).join(', '),
        );
      }
    }

    // Drop every single-column UNIQUE constraint on these columns, whatever its name.
    await queryRunner.query(`
      DO $$
      DECLARE r record;
      BEGIN
        FOR r IN
          SELECT c.conrelid::regclass::text AS tbl, c.conname
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
          WHERE c.contype = 'u' AND array_length(c.conkey, 1) = 1
            AND ((c.conrelid = 'clients'::regclass
                  AND a.attname IN ('email', 'phone', 'identifier'))
              OR (c.conrelid = 'professionals'::regclass
                  AND a.attname IN ('email', 'phone')))
        LOOP
          EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
        END LOOP;
      END $$
    `);

    await queryRunner.query(
      `ALTER TABLE "clients" ALTER COLUMN "email" DROP NOT NULL`,
    );

    for (const { table, column, partial } of SCOPES) {
      await queryRunner.query(
        `CREATE UNIQUE INDEX "${indexName(table, column)}" ON "${table}" ("organizationId", "${column}")` +
          (partial ? ` WHERE "${column}" IS NOT NULL` : ''),
      );
    }

    await queryRunner.query(
      `CREATE TYPE "clients_whatsappconsentsource_enum" AS ENUM ('recepcao', 'whatsapp')`,
    );
    await queryRunner.query(`
      ALTER TABLE "clients"
        ADD COLUMN "waId" character varying,
        ADD COLUMN "whatsappConsentAt" TIMESTAMP,
        ADD COLUMN "whatsappConsentByUserId" uuid,
        ADD COLUMN "whatsappConsentSource" "clients_whatsappconsentsource_enum",
        ADD COLUMN "whatsappOptOutAt" TIMESTAMP
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "clients"
        DROP COLUMN "waId",
        DROP COLUMN "whatsappConsentAt",
        DROP COLUMN "whatsappConsentByUserId",
        DROP COLUMN "whatsappConsentSource",
        DROP COLUMN "whatsappOptOutAt"
    `);
    await queryRunner.query(`DROP TYPE "clients_whatsappconsentsource_enum"`);

    for (const { table, column } of SCOPES) {
      await queryRunner.query(`DROP INDEX "${indexName(table, column)}"`);
    }

    // email was NOT NULL: give clients without one a placeholder so the old rule holds.
    await queryRunner.query(
      `UPDATE "clients" SET "email" = 'sem-email-' || "id" || '@placeholder.invalid' WHERE "email" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "clients" ALTER COLUMN "email" SET NOT NULL`,
    );
    // Only identifier had a database-level global UNIQUE before this migration.
    await queryRunner.query(
      `ALTER TABLE "clients" ADD CONSTRAINT "UQ_clients_identifier" UNIQUE ("identifier")`,
    );
  }
}
