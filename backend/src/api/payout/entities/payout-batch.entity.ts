import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { Uuid } from '@/common/types/common.type';
import { AbstractEntity } from '@/infra/database/entities/abstract.entity';

export enum PayoutBatchStatus {
  PENDING = 0,
  SUBMITTED = 1,
  CONFIRMED = 2,
  FAILED = 3,
}
export enum PayoutTrigger {
  SCHEDULE = 0,
  THRESHOLD = 1,
  MANUAL = 2,
}
export enum ReconciliationStatus {
  PENDING = 0,
  MATCHED = 1,
  MISMATCH = 2,
  NOT_FOUND = 3,
}

@Entity('payout_batch')
@Index('IDX_payout_batch_status', ['status'])
@Index('UQ_payout_batch_tx_hash', ['txHash'], { unique: true })
export class PayoutBatchEntity extends AbstractEntity {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_payout_batch_id',
  })
  id!: Uuid;

  @Column({ type: 'int', default: PayoutBatchStatus.PENDING })
  status!: PayoutBatchStatus;

  @Column({ type: 'int' })
  trigger!: PayoutTrigger;

  @Column({ type: 'varchar', length: 32 })
  network!: string;

  @Column({ name: 'tx_hash', type: 'varchar', length: 64, nullable: true })
  txHash?: string | null;

  // Persist before submission; never include signed envelopes in API responses.
  @Column({ name: 'envelope_xdr', type: 'text', nullable: true, select: false })
  envelopeXdr?: string | null;

  @Column({ name: 'start_ledger', type: 'int', nullable: true })
  startLedger?: number | null;

  @Column({ name: 'max_time', type: 'bigint', nullable: true })
  maxTime?: string | null;

  @Column({ name: 'op_count', type: 'int' })
  opCount!: number;

  @Column({ name: 'total_amount', type: 'bigint' })
  totalAmount!: string;

  @Column({ name: 'submitted_at', type: 'timestamptz', nullable: true })
  submittedAt?: Date | null;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt?: Date | null;

  @Column({ name: 'failure_reason', type: 'text', nullable: true })
  failureReason?: string | null;

  @Column({
    name: 'reconciliation_status',
    type: 'int',
    default: ReconciliationStatus.PENDING,
  })
  reconciliationStatus!: ReconciliationStatus;

  @Column({ name: 'reconciled_at', type: 'timestamptz', nullable: true })
  reconciledAt?: Date | null;

  // Durable, versioned on-chain evidence, retained after RPC history expires.
  @Column({
    name: 'reconciliation_proof',
    type: 'jsonb',
    nullable: true,
    select: false,
  })
  reconciliationProof?: Record<string, unknown> | null;
}
