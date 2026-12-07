import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

import type { Uuid } from '@/common/types/common.type';
import { AbstractEntity } from '@/infra/database/entities/abstract.entity';

@Entity('reconciliation_run')
export class ReconciliationRunEntity extends AbstractEntity {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_reconciliation_run_id',
  })
  id!: Uuid;

  @Column({ type: 'varchar', length: 32 })
  network!: string;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @Column({ type: 'jsonb', default: {} })
  counts!: Record<string, number>;

  /** Atomic integer strings, never floating point amounts. */
  @Column({ type: 'jsonb', default: {} })
  totals!: Record<string, string>;

  @Column({ type: 'jsonb', default: [] })
  mismatches!: Record<string, unknown>[];

  @Column({ type: 'jsonb', default: {} })
  coverage!: Record<string, unknown>;
}
