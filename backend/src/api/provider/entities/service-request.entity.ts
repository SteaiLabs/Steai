import { Uuid } from '@/common/types/common.type';
import { AbstractEntity } from '@/database/entities/abstract.entity';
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
}

@Entity('service_request')
@Index('IDX_service_request_service_id', ['serviceId'])
@Index('IDX_service_request_status', ['status'])
@Index('UQ_service_request_request_id', ['requestId'], { unique: true })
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

  @Column({ name: 'failure_reason', type: 'text', nullable: true })
  failureReason?: string | null;
}
