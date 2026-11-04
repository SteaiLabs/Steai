import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type EntityManager } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';

import {
  ServiceRequestEntity,
  ServiceRequestStatus,
} from '@/api/provider/entities/service-request.entity';
import type { Uuid } from '@/common/types/common.type';
import { SYSTEM_USER_ID } from '@/constants/app.constant';
import { isRetryableFailure } from './gateway-request.state';

export type RequestIdentity = {
  network: string;
  payer: string;
  serviceId: Uuid;
  idempotencyKey: string;
};
export type Reservation =
  | { kind: 'created'; row: ServiceRequestEntity }
  | { kind: 'payment' | 'idempotency'; row: ServiceRequestEntity }
  | { kind: 'limited' };

@Injectable()
export class GatewayRequestStore {
  constructor(
    @InjectRepository(ServiceRequestEntity)
    private readonly repository: Repository<ServiceRequestEntity>,
  ) {}

  findByPaymentHash(paymentHash: string): Promise<ServiceRequestEntity | null> {
    return sensitiveQuery(this.repository)
      .where('request.paymentHash = :paymentHash', { paymentHash })
      .getOne();
  }

  findByRequestId(requestId: string): Promise<ServiceRequestEntity | null> {
    return sensitiveQuery(this.repository)
      .where('request.requestId = :requestId', { requestId })
      .getOne();
  }

  findByIdempotency(
    identity: RequestIdentity,
  ): Promise<ServiceRequestEntity | null> {
    return this.findIdempotency(this.repository, identity);
  }

  /** Verification is bounded and performed first. Admission serializes each payer
   * across processes, rechecks replay BEFORE the rate gate, and reserves identity.
   */
  async reserve(
    data: Partial<ServiceRequestEntity>,
    latestLedger: number,
    maxConcurrent: number,
  ): Promise<Reservation> {
    try {
      return await this.repository.manager.transaction(async (manager) => {
        await this.lockPayer(manager, data.network!, data.payer!);
        const repository = manager.getRepository(ServiceRequestEntity);
        const existing = await sensitiveQuery(repository)
          .where('request.paymentHash = :paymentHash', {
            paymentHash: data.paymentHash,
          })
          .getOne();
        if (existing) return { kind: 'payment', row: existing };
        if (data.idempotencyKey) {
          const prior = await this.findIdempotency(
            repository,
            data as RequestIdentity,
          );
          if (
            prior &&
            (!isRetryableFailure(prior) ||
              prior.requestFingerprint !== data.requestFingerprint)
          )
            return { kind: 'idempotency', row: prior };
        }
        const inFlight = await repository
          .createQueryBuilder('request')
          .where('request.network = :network AND request.payer = :payer', {
            network: data.network,
            payer: data.payer,
          })
          .andWhere(
            '(request.status IN (:...uncertain) OR (request.status IN (:...beforeSubmit) AND (request.authExpirationLedger IS NULL OR request.authExpirationLedger > :latestLedger)))',
            {
              uncertain: [
                ServiceRequestStatus.SETTLING,
                ServiceRequestStatus.SETTLE_UNKNOWN,
              ],
              beforeSubmit: [
                ServiceRequestStatus.CREATED,
                ServiceRequestStatus.VERIFIED,
                ServiceRequestStatus.FORWARDED,
              ],
              latestLedger,
            },
          )
          .getCount();
        if (inFlight >= maxConcurrent) return { kind: 'limited' };
        return {
          kind: 'created',
          row: await repository.save(repository.create(data)),
        };
      });
    } catch (error) {
      if (
        typeof error !== 'object' ||
        error === null ||
        !('code' in error) ||
        error.code !== '23505'
      )
        throw error;
      // Unique indexes remain the final backstop, including non-gateway writers.
      const existing = await this.findByPaymentHash(data.paymentHash!);
      if (existing) return { kind: 'payment', row: existing };
      if (data.idempotencyKey) {
        const prior = await this.findByIdempotency(data as RequestIdentity);
        if (prior) return { kind: 'idempotency', row: prior };
      }
      throw error;
    }
  }

  /** Compare-and-set: a late provider/settle response must not overwrite recovery. */
  async transition(
    requestId: string,
    from: ServiceRequestStatus[],
    patch: Partial<ServiceRequestEntity>,
  ): Promise<boolean> {
    const result = await this.repository.update(
      { requestId, status: In(from) },
      {
        ...patch,
        updatedBy: SYSTEM_USER_ID,
      } as QueryDeepPartialEntity<ServiceRequestEntity>,
    );
    return result.affected === 1;
  }

  private findIdempotency(
    repository: Repository<ServiceRequestEntity>,
    identity: RequestIdentity,
  ): Promise<ServiceRequestEntity | null> {
    return (
      sensitiveQuery(repository)
        .where(
          'request.network = :network AND request.payer = :payer AND request.serviceId = :serviceId AND request.idempotencyKey = :idempotencyKey',
          {
            network: identity.network,
            payer: identity.payer,
            serviceId: identity.serviceId,
            idempotencyKey: identity.idempotencyKey,
          },
        )
        // Transaction start timestamps can be out of commit order while a payer
        // lock is awaited. Always choose the unique active row before failed history.
        .orderBy(
          'CASE WHEN request.status IN (0, 1, 2, 3, 6, 7) THEN 0 ELSE 1 END',
          'ASC',
        )
        .addOrderBy('request.createdAt', 'DESC')
        .addOrderBy('request.id', 'DESC')
        .getOne()
    );
  }

  private async lockPayer(
    manager: EntityManager,
    network: string,
    payer: string,
  ): Promise<void> {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [`${network}:${payer}`],
    );
  }
}

function sensitiveQuery(repository: Repository<ServiceRequestEntity>) {
  return repository
    .createQueryBuilder('request')
    .addSelect([
      'request.signedAuthDigest',
      'request.resultTokenHash',
      'request.responseBody',
      'request.paymentResponse',
      'request.reconciliationProof',
    ]);
}
