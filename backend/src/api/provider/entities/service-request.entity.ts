import { UserEntity } from '@/api/account/entities/user.entity';
import { ReconciliationStatus } from '@/api/payout/entities/payout-batch.entity';
import { PayoutEntity } from '@/api/payout/entities/payout.entity';
import { Uuid } from '@/common/types/common.type';
import { AbstractEntity } from '@/infra/database/entities/abstract.entity';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import { ServiceEntity } from './service.entity';

export enum ServiceRequestStatus {
  CREATED = 0,
  VERIFIED = 1,
  FORWARDED = 2,
  SETTLED = 3,
  PROVIDER_FAILED = 4,
  SETTLE_FAILED = 5,
  SETTLING = 6,
  SETTLE_UNKNOWN = 7,
  PROVIDER_TIMEOUT = 8,
  EXPIRED = 9,
}

export enum RequestSnapshotSource {
  UNKNOWN = 0,
  CAPTURED = 1,
  LEGACY_INFERRED = 2,
}

@Entity('service_request')
@Index('IDX_service_request_service_id', ['serviceId'])
@Index('IDX_service_request_status', ['status'])
@Index('UQ_service_request_request_id', ['requestId'], { unique: true })
@Index('UQ_service_request_payment_hash', ['paymentHash'], { unique: true })
@Index(
  'UQ_service_request_active_idempotency',
  ['network', 'payer', 'serviceId', 'idempotencyKey'],
  {
    unique: true,
    where: '"idempotency_key" IS NOT NULL AND "status" IN (0, 1, 2, 3, 6, 7)',
  },
)
@Index('IDX_service_request_earnings', [
  'providerUserId',
  'status',
  'reconciliationStatus',
  'payoutId',
])
export class ServiceRequestEntity extends AbstractEntity {
  constructor(data?: Partial<ServiceRequestEntity>) {
    super();
    Object.assign(this, data);
  }

  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_service_request_id',
  })
  id!: Uuid;

  @Column({ name: 'service_id', type: 'uuid' })
  serviceId!: Uuid;

  @JoinColumn({
    name: 'service_id',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_service_request_service_id',
  })
  @ManyToOne(() => ServiceEntity, (service) => service.requests, {
    onDelete: 'NO ACTION',
  })
  service: Relation<ServiceEntity>;

  @Column({ name: 'request_id', type: 'varchar', length: 100 })
  requestId!: string;

  @Column({ name: 'payer', type: 'varchar', length: 56, nullable: true })
  payer?: string | null;

  /** PostgreSQL returns bigint columns as strings to preserve atomic precision. */
  @Column({ name: 'provider_amount', type: 'bigint' })
  providerAmount!: string;

  @Column({ name: 'fee_amount', type: 'bigint' })
  feeAmount!: string;

  @Column({ name: 'total_amount', type: 'bigint' })
  totalAmount!: string;

  @Column({ type: 'int', default: ServiceRequestStatus.CREATED })
  status!: ServiceRequestStatus;

  @Column({ name: 'provider_status_code', type: 'int', nullable: true })
  providerStatusCode?: number | null;

  @Column({ name: 'tx_hash', type: 'varchar', length: 128, nullable: true })
  txHash?: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  network?: string | null;

  @Column({ name: 'payment_hash', type: 'varchar', length: 64, nullable: true })
  paymentHash?: string | null;

  // Correlates the exact signed auth. It is PUBLIC on-chain after settlement;
  // never use this digest alone to authorize access to a cached result.
  @Column({
    name: 'signed_auth_digest',
    type: 'varchar',
    length: 64,
    nullable: true,
    select: false,
  })
  signedAuthDigest?: string | null;

  /** Independent off-chain result capability. Only its SHA256 is persisted. */
  @Column({
    name: 'result_token_hash',
    type: 'varchar',
    length: 64,
    nullable: true,
    select: false,
  })
  resultTokenHash?: string | null;

  @Column({ name: 'auth_nonce', type: 'bigint', nullable: true })
  authNonce?: string | null;

  @Column({ name: 'auth_expiration_ledger', type: 'bigint', nullable: true })
  authExpirationLedger?: string | null;

  @Column({ name: 'start_ledger', type: 'int', nullable: true })
  startLedger?: number | null;

  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  idempotencyKey?: string | null;

  @Column({
    name: 'request_fingerprint',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  requestFingerprint?: string | null;

  @Column({ name: 'provider_user_id', type: 'uuid', nullable: true })
  providerUserId?: Uuid | null;

  @ManyToOne(() => UserEntity, { onDelete: 'NO ACTION', nullable: true })
  @JoinColumn({
    name: 'provider_user_id',
    foreignKeyConstraintName: 'FK_service_request_provider_user_id',
  })
  providerUser?: Relation<UserEntity> | null;

  @Column({
    name: 'payout_wallet',
    type: 'varchar',
    length: 56,
    nullable: true,
  })
  payoutWallet?: string | null;

  @Column({
    name: 'snapshot_source',
    type: 'int',
    default: RequestSnapshotSource.UNKNOWN,
  })
  snapshotSource!: RequestSnapshotSource;

  @Column({ name: 'pay_to', type: 'varchar', length: 56, nullable: true })
  payTo?: string | null;

  @Column({
    name: 'response_body',
    type: 'jsonb',
    nullable: true,
    select: false,
  })
  responseBody?: unknown;

  @Column({ name: 'response_status_code', type: 'int', nullable: true })
  responseStatusCode?: number | null;

  @Column({
    name: 'payment_response',
    type: 'text',
    nullable: true,
    select: false,
  })
  paymentResponse?: string | null;

  @Column({ name: 'settling_at', type: 'timestamptz', nullable: true })
  settlingAt?: Date | null;

  @Column({ name: 'settled_at', type: 'timestamptz', nullable: true })
  settledAt?: Date | null;

  @Column({ name: 'payout_id', type: 'uuid', nullable: true })
  payoutId?: Uuid | null;

  @ManyToOne(() => PayoutEntity, { onDelete: 'NO ACTION', nullable: true })
  @JoinColumn({
    name: 'payout_id',
    foreignKeyConstraintName: 'FK_service_request_payout_id',
  })
  payout?: Relation<PayoutEntity> | null;

  @Column({
    name: 'reconciliation_status',
    type: 'int',
    default: ReconciliationStatus.PENDING,
  })
  reconciliationStatus!: ReconciliationStatus;

  @Column({ name: 'reconciled_at', type: 'timestamptz', nullable: true })
  reconciledAt?: Date | null;

  // Store full positive proof or complete absence coverage, not just a boolean.
  @Column({
    name: 'reconciliation_proof',
    type: 'jsonb',
    nullable: true,
    select: false,
  })
  reconciliationProof?: Record<string, unknown> | null;

  @Column({ name: 'failure_reason', type: 'text', nullable: true })
  failureReason?: string | null;
}
