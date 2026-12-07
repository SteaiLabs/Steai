import { MigrationInterface, QueryRunner } from 'typeorm';

export class ServiceSlugPartialUnique1795494976448 implements MigrationInterface {
  name = 'ServiceSlugPartialUnique1795494976448';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DROP INDEX "public"."UQ_service_slug"
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_service_live_slug" ON "service" ("slug")
            WHERE "deleted_at" IS NULL
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DROP INDEX "public"."UQ_service_live_slug"
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_service_slug" ON "service" ("slug")
        `);
  }
}
