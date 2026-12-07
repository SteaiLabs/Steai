import { UserEntity } from '@/api/account/entities/user.entity';
import { Uuid } from '@/common/types/common.type';
import { AbstractEntity } from '@/infra/database/entities/abstract.entity';
import {
  Column,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import { ServiceRequestEntity } from './service-request.entity';

export enum ServiceStatus {
  DRAFT = 0,
  ACTIVE = 1,
  PAUSED = 2,
}

export type ServiceFormat = Record<string, unknown>;

@Entity('service')
@Index('UQ_service_live_slug', ['slug'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
@Index('IDX_service_user_id', ['userId'])
@Index('IDX_service_status', ['status'])
export class ServiceEntity extends AbstractEntity {
  constructor(data?: Partial<ServiceEntity>) {
    super();
    Object.assign(this, data);
  }

  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_service_id' })
  id!: Uuid;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: Uuid;

  @JoinColumn({
    name: 'user_id',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_service_user_id',
  })
  @ManyToOne(() => UserEntity, { onDelete: 'NO ACTION' })
  user: Relation<UserEntity>;

  @Column({ type: 'varchar', length: 100 })
  slug!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ type: 'varchar', length: 50, default: '' })
  category!: string;

  @Column({ name: 'input_format', type: 'jsonb', default: {} })
  inputFormat!: ServiceFormat;

  @Column({ name: 'output_format', type: 'jsonb', default: {} })
  outputFormat!: ServiceFormat;

  @Column({ name: 'endpoint_url', type: 'varchar', length: 2048 })
  endpointUrl!: string;

  /** PostgreSQL returns bigint columns as strings to preserve atomic precision. */
  @Column({ name: 'price_amount', type: 'bigint' })
  priceAmount!: string;

  @Column({ name: 'payout_wallet', type: 'varchar', length: 56 })
  payoutWallet!: string;

  @Column({ name: 'timeout_ms', type: 'int', default: 30_000 })
  timeoutMs!: number;

  @Column({ type: 'int', default: ServiceStatus.DRAFT })
  status!: ServiceStatus;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamptz',
    default: null,
  })
  deletedAt: Date;

  @OneToMany(
    () => ServiceRequestEntity,
    (serviceRequest) => serviceRequest.service,
  )
  requests?: Relation<ServiceRequestEntity[]>;
}
