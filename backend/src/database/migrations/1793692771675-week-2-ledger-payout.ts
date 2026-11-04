import { MigrationInterface, QueryRunner } from 'typeorm';

export class Week2LedgerPayout1793692771675 implements MigrationInterface {
  name = 'Week2LedgerPayout1793692771675';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "payout_batch" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "status" integer NOT NULL DEFAULT '0',
                "trigger" integer NOT NULL,
                "network" character varying(32) NOT NULL,
                "tx_hash" character varying(64),
                "envelope_xdr" text,
                "start_ledger" integer,
                "max_time" bigint,
                "op_count" integer NOT NULL,
                "total_amount" bigint NOT NULL,
                "submitted_at" TIMESTAMP WITH TIME ZONE,
                "confirmed_at" TIMESTAMP WITH TIME ZONE,
                "failure_reason" text,
                "reconciliation_status" integer NOT NULL DEFAULT '0',
                "reconciled_at" TIMESTAMP WITH TIME ZONE,
                "reconciliation_proof" jsonb,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_payout_batch_id" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_payout_batch_tx_hash" ON "payout_batch" ("tx_hash")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_payout_batch_status" ON "payout_batch" ("status")
        `);
    await queryRunner.query(`
            CREATE TABLE "payout" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "batch_id" uuid NOT NULL,
                "provider_user_id" uuid NOT NULL,
                "payout_wallet" character varying(56) NOT NULL,
                "amount" bigint NOT NULL,
                "request_count" integer NOT NULL,
                "status" integer NOT NULL DEFAULT '0',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_payout_id" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_payout_batch_provider_wallet" ON "payout" ("batch_id", "provider_user_id", "payout_wallet")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_payout_provider_user_id" ON "payout" ("provider_user_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "reconciliation_run" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "network" character varying(32) NOT NULL,
                "completed_at" TIMESTAMP WITH TIME ZONE,
                "counts" jsonb NOT NULL DEFAULT '{}',
                "totals" jsonb NOT NULL DEFAULT '{}',
                "mismatches" jsonb NOT NULL DEFAULT '[]',
                "coverage" jsonb NOT NULL DEFAULT '{}',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "created_by" character varying NOT NULL,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_by" character varying NOT NULL,
                CONSTRAINT "PK_reconciliation_run_id" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "network" character varying(32)
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "payment_hash" character varying(64)
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "signed_auth_digest" character varying(64)
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "auth_nonce" bigint
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "auth_expiration_ledger" bigint
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "start_ledger" integer
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "idempotency_key" character varying(100)
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "request_fingerprint" character varying(64)
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "provider_user_id" uuid
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "payout_wallet" character varying(56)
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "snapshot_source" integer NOT NULL DEFAULT '0'
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "pay_to" character varying(56)
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "response_body" jsonb
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "response_status_code" integer
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "payment_response" text
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "settling_at" TIMESTAMP WITH TIME ZONE
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "settled_at" TIMESTAMP WITH TIME ZONE
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "payout_id" uuid
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "reconciliation_status" integer NOT NULL DEFAULT '0'
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "reconciled_at" TIMESTAMP WITH TIME ZONE
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD "reconciliation_proof" jsonb
        `);
    // Legacy snapshots are inferred from CURRENT service ownership/wallet,
    // not historical facts. Keep auth, network, response and proof NULL:
    // these cannot be reconstructed safely from the old rows.
    await queryRunner.query(`
            UPDATE "service_request" AS request
            SET "provider_user_id" = service."user_id",
                "payout_wallet" = service."payout_wallet",
                "snapshot_source" = 2
            FROM "service" AS service
            WHERE request."service_id" = service."id"
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_service_request_earnings" ON "service_request" (
                "provider_user_id",
                "status",
                "reconciliation_status",
                "payout_id"
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_service_request_active_idempotency" ON "service_request" (
                "network",
                "payer",
                "service_id",
                "idempotency_key"
            )
            WHERE "idempotency_key" IS NOT NULL
                AND "status" IN (0, 1, 2, 3, 6, 7)
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_service_request_payment_hash" ON "service_request" ("payment_hash")
        `);
    await queryRunner.query(`
            ALTER TABLE "payout"
            ADD CONSTRAINT "FK_payout_batch_id" FOREIGN KEY ("batch_id") REFERENCES "payout_batch"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "payout"
            ADD CONSTRAINT "FK_payout_provider_user_id" FOREIGN KEY ("provider_user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD CONSTRAINT "FK_service_request_provider_user_id" FOREIGN KEY ("provider_user_id") REFERENCES "user"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request"
            ADD CONSTRAINT "FK_service_request_payout_id" FOREIGN KEY ("payout_id") REFERENCES "payout"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP CONSTRAINT "FK_service_request_payout_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP CONSTRAINT "FK_service_request_provider_user_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "payout" DROP CONSTRAINT "FK_payout_provider_user_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "payout" DROP CONSTRAINT "FK_payout_batch_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_service_request_payment_hash"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_service_request_active_idempotency"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_service_request_earnings"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "reconciliation_proof"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "reconciled_at"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "reconciliation_status"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "payout_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "settled_at"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "settling_at"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "payment_response"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "response_status_code"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "response_body"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "pay_to"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "snapshot_source"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "payout_wallet"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "provider_user_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "request_fingerprint"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "idempotency_key"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "start_ledger"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "auth_expiration_ledger"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "auth_nonce"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "signed_auth_digest"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "payment_hash"
        `);
    await queryRunner.query(`
            ALTER TABLE "service_request" DROP COLUMN "network"
        `);
    await queryRunner.query(`
            DROP TABLE "reconciliation_run"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_payout_provider_user_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_payout_batch_provider_wallet"
        `);
    await queryRunner.query(`
            DROP TABLE "payout"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_payout_batch_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_payout_batch_tx_hash"
        `);
    await queryRunner.query(`
            DROP TABLE "payout_batch"
        `);
  }
}
