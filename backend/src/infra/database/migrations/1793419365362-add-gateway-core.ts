import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGatewayCore1793419365362 implements MigrationInterface {
  name = 'AddGatewayCore1793419365362';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "service_request" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "service_id" uuid NOT NULL,
                "request_id" character varying(100) NOT NULL,
                "payer" character varying(56),
                "provider_amount" bigint NOT NULL,
                "fee_amount" bigint NOT NULL,
                "total_amount" bigint NOT NULL,
                "status" integer NOT NULL DEFAULT '0',
                "provider_status_code" integer,
                "tx_hash" character varying(128),
                "failure_reason" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_service_request_id" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_service_request_request_id" ON "service_request" ("request_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_service_request_status" ON "service_request" ("status")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_service_request_service_id" ON "service_request" ("service_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "service" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" uuid NOT NULL,
                "slug" character varying(100) NOT NULL,
                "name" character varying(100) NOT NULL,
                "description" text NOT NULL DEFAULT '',
                "category" character varying(50) NOT NULL DEFAULT '',
                "input_format" jsonb NOT NULL DEFAULT '{}',
                "output_format" jsonb NOT NULL DEFAULT '{}',
                "endpoint_url" character varying(2048) NOT NULL,
                "price_amount" bigint NOT NULL,
                "payout_wallet" character varying(56) NOT NULL,
                "timeout_ms" integer NOT NULL DEFAULT '30000',
                "status" integer NOT NULL DEFAULT '0',
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_service_id" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_service_status" ON "service" ("status")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_service_user_id" ON "service" ("user_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_service_slug" ON "service" ("slug")
        `);
    await queryRunner.query(`
            CREATE TABLE "provider_domain" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" uuid NOT NULL,
                "host" character varying(255) NOT NULL,
                "verification_token" character varying(128) NOT NULL,
                "status" integer NOT NULL DEFAULT '0',
                "verified_at" TIMESTAMP WITH TIME ZONE,
                "last_checked_at" TIMESTAMP WITH TIME ZONE,
                "last_error" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_provider_domain_id" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_provider_domain_user_id" ON "provider_domain" ("user_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_provider_domain_host_verified" ON "provider_domain" ("host")
            WHERE "status" = 1
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD CONSTRAINT "FK_service_request_service_id" FOREIGN KEY ("service_id") REFERENCES "service"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "service"
            ADD CONSTRAINT "FK_service_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "provider_domain"
            ADD CONSTRAINT "FK_provider_domain_user_id" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "provider_domain" DROP CONSTRAINT "FK_provider_domain_user_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "service" DROP CONSTRAINT "FK_service_user_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP CONSTRAINT "FK_service_request_service_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_provider_domain_host_verified"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_provider_domain_user_id"
        `);
    await queryRunner.query(`
            DROP TABLE "provider_domain"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_service_slug"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_service_user_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_service_status"
        `);
    await queryRunner.query(`
            DROP TABLE "service"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_service_request_service_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_service_request_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_service_request_request_id"
        `);
    await queryRunner.query(`
            DROP TABLE "service_request"
        `);
  }
}
