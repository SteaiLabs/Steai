import { UserEntity } from '@/api/account/entities/user.entity';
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

export enum ProviderDomainStatus {
  PENDING = 0,
  VERIFIED = 1,
  FAILED = 2,
}

@Entity('provider_domain')
@Index('UQ_provider_domain_host_verified', ['host'], {
  unique: true,
  where: '"status" = 1',
})
@Index('IDX_provider_domain_user_id', ['userId'])
export class ProviderDomainEntity extends AbstractEntity {
  constructor(data?: Partial<ProviderDomainEntity>) {
    super();
    Object.assign(this, data);
  }

  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_provider_domain_id',
  })
  id!: Uuid;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: Uuid;

  @JoinColumn({
    name: 'user_id',
    referencedColumnName: 'id',
    foreignKeyConstraintName: 'FK_provider_domain_user_id',
  })
  @ManyToOne(() => UserEntity, { onDelete: 'NO ACTION' })
  user: Relation<UserEntity>;

  @Column({ type: 'varchar', length: 255 })
  host!: string;

  @Column({ name: 'verification_token', type: 'varchar', length: 128 })
  verificationToken!: string;

  @Column({ type: 'int', default: ProviderDomainStatus.PENDING })
  status!: ProviderDomainStatus;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt?: Date | null;

  @Column({ name: 'last_checked_at', type: 'timestamptz', nullable: true })
  lastCheckedAt?: Date | null;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError?: string | null;
}
