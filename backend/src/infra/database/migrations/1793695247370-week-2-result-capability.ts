import { MigrationInterface, QueryRunner } from 'typeorm';

export class Week2ResultCapability1793695247370 implements MigrationInterface {
  name = 'Week2ResultCapability1793695247370';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "result_token_hash" character varying(64)
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "result_token_hash"
        `);
  }
}
