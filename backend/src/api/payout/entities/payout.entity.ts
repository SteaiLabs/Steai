import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';

import { UserEntity } from '@/api/account/entities/user.entity';
import type { Uuid } from '@/common/types/common.type';
import { AbstractEntity } from '@/infra/database/entities/abstract.entity';
import { PayoutBatchEntity } from './payout-batch.entity';

export enum PayoutStatus {
  PENDING = 0,
  CONFIRMED = 1,
  FAILED = 2,
}

@Entity('payout')
@Index('IDX_payout_provider_user_id', ['providerUserId'])
@Index(
  'UQ_payout_batch_provider_wallet',
  ['batchId', 'providerUserId', 'payoutWallet'],
  { unique: true },
)
export class PayoutEntity extends AbstractEntity {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_payout_id' })
  id!: Uuid;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId!: Uuid;

  @ManyToOne(() => PayoutBatchEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'batch_id',
    foreignKeyConstraintName: 'FK_payout_batch_id',
  })
  batch: Relation<PayoutBatchEntity>;

  @Column({ name: 'provider_user_id', type: 'uuid' })
  providerUserId!: Uuid;

  @ManyToOne(() => UserEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'provider_user_id',
    foreignKeyConstraintName: 'FK_payout_provider_user_id',
  })
  providerUser: Relation<UserEntity>;

  @Column({ name: 'payout_wallet', type: 'varchar', length: 56 })
  payoutWallet!: string;

  @Column({ type: 'bigint' })
  amount!: string;

  @Column({ name: 'request_count', type: 'int' })
  requestCount!: number;

  @Column({ type: 'int', default: PayoutStatus.PENDING })
  status!: PayoutStatus;
}
