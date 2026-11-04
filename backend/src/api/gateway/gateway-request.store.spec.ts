import { In } from 'typeorm';

import {
  ServiceRequestEntity,
  ServiceRequestStatus as Status,
} from '@/api/provider/entities/service-request.entity';
import type { Uuid } from '@/common/types/common.type';
import { GatewayRequestStore } from './gateway-request.store';

function query(row: ServiceRequestEntity | null = null, count = 0) {
  const builder = {
    addSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    getOne: jest.fn().mockResolvedValue(row),
    getCount: jest.fn().mockResolvedValue(count),
  };
  for (const name of [
    'addSelect',
    'where',
    'andWhere',
    'orderBy',
    'addOrderBy',
  ] as const)
    builder[name].mockReturnValue(builder);
  return builder;
}
function harness() {
  const scopedQueries: ReturnType<typeof query>[] = [];
  const globalQueries: ReturnType<typeof query>[] = [];
  const scoped = {
    createQueryBuilder: jest.fn(() => scopedQueries.shift() ?? query()),
    create: jest.fn((data) => new ServiceRequestEntity(data)),
    save: jest.fn(async (data) => data),
    existsBy: jest.fn().mockResolvedValue(false),
  };
  const manager = {
    query: jest.fn().mockResolvedValue([]),
    getRepository: jest.fn(() => scoped),
  };
  const repository = {
    manager: { transaction: jest.fn(async (run) => run(manager)) },
    createQueryBuilder: jest.fn(() => globalQueries.shift() ?? query()),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  return {
    store: new GatewayRequestStore(repository as never),
    manager,
    repository,
    scoped,
    scopedQueries,
    globalQueries,
  };
}
const data: Partial<ServiceRequestEntity> = {
  requestId: 'request-id',
  network: 'stellar:testnet',
  payer: 'payer',
  serviceId: 'service-id' as Uuid,
  paymentHash: 'payment-hash',
  idempotencyKey: 'key',
  requestFingerprint: 'fingerprint',
  status: Status.VERIFIED,
};
const identity = {
  network: data.network!,
  payer: data.payer!,
  serviceId: data.serviceId!,
  idempotencyKey: data.idempotencyKey!,
};

describe('GatewayRequestStore', () => {
  it('holds a PostgreSQL payer transaction lock and only uses transaction repositories for admission', async () => {
    const h = harness();
    const existing = query();
    const prior = query();
    const count = query();
    h.scopedQueries.push(existing, prior, count);
    expect(await h.store.reserve(data, 100, 3)).toMatchObject({
      kind: 'created',
      row: data,
    });
    expect(h.manager.query).toHaveBeenCalledWith(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      ['stellar:testnet:payer'],
    );
    expect(h.manager.query.mock.invocationCallOrder[0]).toBeLessThan(
      existing.getOne.mock.invocationCallOrder[0],
    );
    expect(h.manager.getRepository).toHaveBeenCalledWith(ServiceRequestEntity);
    expect(h.repository.createQueryBuilder).not.toHaveBeenCalled();
    expect(h.scoped.save).toHaveBeenCalledTimes(1);
    expect(prior.where).toHaveBeenCalledWith(
      expect.stringContaining('request.serviceId'),
      identity,
    );
    expect(prior.orderBy).toHaveBeenCalledWith(
      'CASE WHEN request.status IN (0, 1, 2, 3, 6, 7) THEN 0 ELSE 1 END',
      'ASC',
    );
    expect(count.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('authExpirationLedger'),
      expect.objectContaining({
        uncertain: [Status.SETTLING, Status.SETTLE_UNKNOWN],
        latestLedger: 100,
      }),
    );
  });

  it('rechecks duplicate payment and idempotency before counting capacity', async () => {
    const h = harness();
    const row = new ServiceRequestEntity(data);
    const unused = query(null, 99);
    h.scopedQueries.push(query(row), unused);
    expect(await h.store.reserve(data, 100, 3)).toMatchObject({
      kind: 'payment',
      row,
    });
    expect(unused.getCount).not.toHaveBeenCalled();
    h.scopedQueries.length = 0;
    h.scopedQueries.push(
      query(),
      query(new ServiceRequestEntity({ ...data, status: Status.SETTLED })),
      unused,
    );
    expect(await h.store.reserve(data, 100, 3)).toMatchObject({
      kind: 'idempotency',
    });
    expect(unused.getCount).not.toHaveBeenCalled();
    expect(h.scoped.save).not.toHaveBeenCalled();
  });

  it('permits a new payment after provider failure, but never a changed body or legacy ambiguous failure', async () => {
    const h = harness();
    for (const [status, fingerprint, kind] of [
      [Status.PROVIDER_FAILED, 'fingerprint', 'created'],
      [Status.PROVIDER_FAILED, 'changed', 'idempotency'],
      [Status.SETTLE_FAILED, 'fingerprint', 'idempotency'],
    ] as const) {
      h.scopedQueries.length = 0;
      h.scopedQueries.push(
        query(),
        query(
          new ServiceRequestEntity({
            ...data,
            status,
            requestFingerprint: fingerprint,
          }),
        ),
        query(),
      );
      expect((await h.store.reserve(data, 100, 3)).kind).toBe(kind);
    }
    expect(h.scoped.save).toHaveBeenCalledTimes(1);
  });

  it('refuses a full payer before insertion and does not require an idempotency key', async () => {
    const h = harness();
    h.scopedQueries.push(query(), query(null, 3));
    expect(
      await h.store.reserve({ ...data, idempotencyKey: null }, 100, 3),
    ).toEqual({ kind: 'limited' });
    expect(h.scoped.save).not.toHaveBeenCalled();
  });

  it('recovers unique-identity races but propagates unrelated database errors', async () => {
    const h = harness();
    const row = new ServiceRequestEntity(data);
    h.scoped.save.mockRejectedValueOnce({ code: '23505' });
    h.globalQueries.push(query(row));
    expect(await h.store.reserve(data, 100, 3)).toMatchObject({
      kind: 'payment',
    });
    h.scoped.save.mockRejectedValueOnce({ code: '23505' });
    h.globalQueries.push(query(), query(row));
    expect(await h.store.reserve(data, 100, 3)).toMatchObject({
      kind: 'idempotency',
    });
    h.scoped.save.mockRejectedValueOnce(new Error('unavailable'));
    await expect(h.store.reserve(data, 100, 3)).rejects.toThrow('unavailable');
    h.scoped.save.mockRejectedValueOnce({ code: '23505' });
    await expect(h.store.reserve(data, 100, 3)).rejects.toEqual({
      code: '23505',
    });
  });

  it('loads hidden fields deliberately and uses conditional status updates, not stale entity saves', async () => {
    const h = harness();
    const q = query(new ServiceRequestEntity(data));
    h.globalQueries.push(q);
    expect(await h.store.findByRequestId('request-id')).toMatchObject(data);
    expect(q.addSelect).toHaveBeenCalledWith(
      expect.arrayContaining([
        'request.resultTokenHash',
        'request.signedAuthDigest',
        'request.responseBody',
        'request.reconciliationProof',
      ]),
    );
    expect(
      await h.store.transition(
        'request-id',
        [Status.SETTLING, Status.SETTLE_UNKNOWN],
        { status: Status.SETTLED },
      ),
    ).toBe(true);
    expect(h.repository.update).toHaveBeenCalledWith(
      {
        requestId: 'request-id',
        status: In([Status.SETTLING, Status.SETTLE_UNKNOWN]),
      },
      expect.objectContaining({ status: Status.SETTLED }),
    );
    h.repository.update.mockResolvedValueOnce({ affected: 0 });
    expect(
      await h.store.transition('request-id', [Status.SETTLING], {
        status: Status.SETTLE_UNKNOWN,
      }),
    ).toBe(false);
  });
});
