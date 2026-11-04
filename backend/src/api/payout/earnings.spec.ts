import { HttpStatus, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { instanceToPlain, plainToInstance } from 'class-transformer';
import { DataSource, type SelectQueryBuilder } from 'typeorm';

import type { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { PostEntity } from '@/api/post/entities/post.entity';
import {
  ServiceRequestEntity,
  ServiceRequestStatus,
} from '@/api/provider/entities/service-request.entity';
import { ServiceEntity } from '@/api/provider/entities/service.entity';
import { SessionEntity } from '@/api/user/entities/session.entity';
import { UserEntity } from '@/api/user/entities/user.entity';
import type { Uuid } from '@/common/types/common.type';
import type { AllConfigType } from '@/config/config.type';
import { Order } from '@/constants/app.constant';
import { EarningsPageReqDto } from './dto/earnings-page.req.dto';
import { EarningsPayoutResDto } from './dto/earnings-payout.res.dto';
import { EarningsRequestResDto } from './dto/earnings-request.res.dto';
import { EarningsSummaryResDto } from './dto/earnings-summary.res.dto';
import { EarningsController } from './earnings.controller';
import { EarningsService } from './earnings.service';
import {
  earningsStatus,
  EarningsStatus,
  type EarningsEvidence,
} from './earnings.state';
import {
  PayoutBatchEntity,
  PayoutBatchStatus,
  ReconciliationStatus,
} from './entities/payout-batch.entity';
import { PayoutEntity, PayoutStatus } from './entities/payout.entity';

const A = '00000000-0000-4000-8000-000000000001' as Uuid;
const B = '00000000-0000-4000-8000-000000000002' as Uuid;
const userA: JwtPayloadType = { id: A, role: 1, sessionId: A, iat: 0, exp: 1 };
const userB: JwtPayloadType = { ...userA, id: B };
const sensitive = {
  responseBody: { private: 'secret-response' },
  paymentResponse: 'secret-header',
  signedAuthDigest: 'secret-digest',
  resultTokenHash: 'secret-capability',
  reconciliationProof: { private: 'secret-proof' },
  envelopeXdr: 'secret-envelope',
};
const evidence: EarningsEvidence = {
  status: ServiceRequestStatus.SETTLED,
  reconciliationStatus: ReconciliationStatus.MATCHED,
  hasPayout: false,
  payoutStatus: null,
  batchStatus: null,
  batchReconciliationStatus: null,
};
const reserved: EarningsEvidence = {
  ...evidence,
  hasPayout: true,
  payoutStatus: PayoutStatus.PENDING,
  batchStatus: PayoutBatchStatus.SUBMITTED,
  batchReconciliationStatus: ReconciliationStatus.PENDING,
};
const paid: EarningsEvidence = {
  ...reserved,
  payoutStatus: PayoutStatus.CONFIRMED,
  batchStatus: PayoutBatchStatus.CONFIRMED,
  batchReconciliationStatus: ReconciliationStatus.MATCHED,
};

class MetadataOnlyDataSource extends DataSource {
  async prepare() {
    await this.buildMetadatas();
  }
}

// Real TypeORM metadata/query compilation; no database/Redis connection or app
// process. Only terminal execution is stubbed, retaining generated SQL checks.
let source: MetadataOnlyDataSource;
beforeAll(async () => {
  source = new MetadataOnlyDataSource({
    type: 'postgres',
    entities: [
      ServiceRequestEntity,
      ServiceEntity,
      PayoutEntity,
      PayoutBatchEntity,
      UserEntity,
      SessionEntity,
      PostEntity,
    ],
  });
  await source.prepare();
});
afterEach(() => jest.restoreAllMocks());

function receipt(
  providerUserId = A,
  patch: Partial<ServiceRequestEntity> = {},
) {
  return new ServiceRequestEntity({
    id: A,
    providerUserId,
    serviceId: B,
    requestId: 'receipt',
    providerAmount: '9007199254740993',
    feeAmount: '7',
    totalAmount: '9007199254741000',
    status: ServiceRequestStatus.SETTLED,
    reconciliationStatus: ReconciliationStatus.MATCHED,
    createdAt: new Date('2026-11-01T00:00:00Z'),
    ...sensitive,
    ...patch,
  });
}

function harness(
  rows: ServiceRequestEntity[] = [],
  items: PayoutEntity[] = [],
) {
  const requests = source.getRepository(ServiceRequestEntity);
  const payouts = source.getRepository(PayoutEntity);
  const queries: SelectQueryBuilder<ServiceRequestEntity | PayoutEntity>[] = [];
  const groups = new Map<
    Uuid,
    (EarningsEvidence & { amount: string; requestCount: string })[]
  >();
  const makeRequests = requests.createQueryBuilder.bind(requests);
  const makePayouts = payouts.createQueryBuilder.bind(payouts);
  jest.spyOn(requests, 'createQueryBuilder').mockImplementation((alias) => {
    const query = makeRequests(alias);
    queries.push(query);
    const owned = () =>
      rows.filter(
        (row) => row.providerUserId === query.getParameters().providerUserId,
      );
    jest.spyOn(query, 'getMany').mockImplementation(async () => {
      const { skip = 0, take } = query.expressionMap;
      return owned().slice(skip, skip + (take ?? owned().length));
    });
    jest
      .spyOn(query, 'getCount')
      .mockImplementation(async () => owned().length);
    jest
      .spyOn(query, 'getRawMany')
      .mockImplementation(
        async () => groups.get(query.getParameters().providerUserId) ?? [],
      );
    return query;
  });
  jest.spyOn(payouts, 'createQueryBuilder').mockImplementation((alias) => {
    const query = makePayouts(alias);
    queries.push(query);
    const owned = () =>
      items.filter(
        (row) => row.providerUserId === query.getParameters().providerUserId,
      );
    jest.spyOn(query, 'getMany').mockImplementation(async () => {
      const { skip = 0, take } = query.expressionMap;
      return owned().slice(skip, skip + (take ?? owned().length));
    });
    jest
      .spyOn(query, 'getCount')
      .mockImplementation(async () => owned().length);
    return query;
  });
  const config = new ConfigService<AllConfigType>({
    payout: { enabled: false, intervalMs: 300000 },
  } as AllConfigType);
  const service = new EarningsService(requests, payouts, config);
  return {
    service,
    controller: new EarningsController(service),
    queries,
    groups,
  };
}

function assertSafeQuery(
  query: SelectQueryBuilder<ServiceRequestEntity | PayoutEntity>,
) {
  const sql = query.getSql();
  for (const forbidden of [
    'response_body',
    'payment_response',
    'signed_auth_digest',
    'result_token_hash',
    'reconciliation_proof',
    'envelope_xdr',
    'failure_reason',
  ])
    expect(sql).not.toContain(forbidden);
  for (const { selection } of query.expressionMap.selects) {
    expect(['request', 'payout', 'batch', 'service']).not.toContain(selection);
  }
}
function assertNoSecrets(value: unknown) {
  const json = JSON.stringify(value);
  for (const field of Object.keys(sensitive)) expect(json).not.toContain(field);
  expect(json).not.toContain('secret-');
}

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
});
const queryDto = (
  query: Record<string, unknown> = {},
): Promise<EarningsPageReqDto> =>
  pipe.transform(query, { type: 'query', metatype: EarningsPageReqDto });

describe('earnings state classification', () => {
  it.each([
    [evidence, EarningsStatus.PENDING],
    [reserved, EarningsStatus.IN_PAYOUT],
    [paid, EarningsStatus.PAID],
    [
      { ...paid, reconciliationStatus: ReconciliationStatus.PENDING },
      EarningsStatus.UNVERIFIED,
    ],
    [
      { ...paid, batchReconciliationStatus: ReconciliationStatus.MISMATCH },
      EarningsStatus.UNVERIFIED,
    ],
    [
      { ...paid, payoutStatus: PayoutStatus.PENDING },
      EarningsStatus.UNVERIFIED,
    ],
    [
      { ...reserved, batchStatus: PayoutBatchStatus.PENDING },
      EarningsStatus.IN_PAYOUT,
    ],
    [
      { ...reserved, batchStatus: PayoutBatchStatus.FAILED },
      EarningsStatus.UNVERIFIED,
    ],
    [
      { ...reserved, payoutStatus: PayoutStatus.FAILED },
      EarningsStatus.UNVERIFIED,
    ],
    [
      { ...reserved, payoutStatus: null, batchStatus: null },
      EarningsStatus.UNVERIFIED,
    ],
    [{ ...paid, status: 123 }, EarningsStatus.UNVERIFIED],
    [{ ...evidence, reconciliationStatus: 123 }, EarningsStatus.UNVERIFIED],
    [{ ...paid, payoutStatus: 123 }, EarningsStatus.UNVERIFIED],
    [{ ...paid, batchStatus: 123 }, EarningsStatus.UNVERIFIED],
    [
      { ...reserved, batchReconciliationStatus: 123 },
      EarningsStatus.UNVERIFIED,
    ],
  ])('classifies %j as %s', (row, expected) => {
    expect(earningsStatus(row)).toBe(expected);
  });

  it.each([
    ServiceRequestStatus.SETTLING,
    ServiceRequestStatus.SETTLE_UNKNOWN,
    ServiceRequestStatus.SETTLE_FAILED,
  ])('never calls ambiguous status %s unpaid', (status) => {
    expect(earningsStatus({ ...evidence, status })).toBe(
      EarningsStatus.UNRESOLVED,
    );
  });
  it.each([
    ServiceRequestStatus.CREATED,
    ServiceRequestStatus.VERIFIED,
    ServiceRequestStatus.FORWARDED,
    ServiceRequestStatus.PROVIDER_FAILED,
    ServiceRequestStatus.PROVIDER_TIMEOUT,
    ServiceRequestStatus.EXPIRED,
  ])('separates non-payable status %s', (status) => {
    expect(earningsStatus({ ...evidence, status })).toBe(
      EarningsStatus.NOT_PAYABLE,
    );
  });
});

describe('earnings read API', () => {
  it('scopes requests by JWT snapshot, preserving transferred/deleted/missing services', async () => {
    const rows = [
      receipt(A, {
        service: new ServiceEntity({
          id: B,
          userId: B,
          name: 'Transferred and deleted',
          deletedAt: new Date(),
        }),
      }),
      receipt(A, { id: B, service: null }),
      receipt(B, { requestId: 'other-provider' }),
      receipt(null, { requestId: 'legacy-without-snapshot' }),
    ];
    const h = harness(rows);
    const page = await queryDto({ providerUserId: B, userId: B });
    const response = await h.controller.requests(userA, page);
    expect(response.data.map((row) => row.serviceName)).toEqual([
      'Transferred and deleted',
      null,
    ]);
    expect(response.pagination.totalRecords).toBe(2);
    const query = h.queries[0];
    const sql = query.getSql();
    expect(sql).toContain('LEFT JOIN "service" "service"');
    expect(sql).not.toContain('deleted_at');
    expect(sql).not.toContain('"service"."user_id"');
    expect(sql).toContain('WHERE "request"."provider_user_id" = $1');
    expect(sql).toContain('"payout"."provider_user_id" = $1');
    expect(query.getParameters()).toEqual({ providerUserId: A });
    assertSafeQuery(query);
    assertNoSecrets(response);
    expect(response.data[0]).toMatchObject({
      providerAmount: '900719925.4740993',
      feeAmount: '0.0000007',
      totalAmount: '900719925.4741000',
      earningsStatus: EarningsStatus.PENDING,
    });
    const other = await h.controller.requests(userB, page);
    expect(other.data.map((row) => row.requestId)).toEqual(['other-provider']);
    expect(h.queries[1].getParameters()).toEqual({ providerUserId: B });
  });

  it('keeps unknown statuses numeric and hides corrupt cross-owner payout IDs', async () => {
    const h = harness([
      receipt(A, {
        status: 500 as ServiceRequestStatus,
        payoutId: B,
        payout: null,
      }),
    ]);
    const { data } = await h.service.findRequests(A, await queryDto());
    expect(data[0]).toMatchObject({
      status: 500,
      payoutId: null,
      earningsStatus: EarningsStatus.UNVERIFIED,
    });
  });

  it('returns only own payout items and safe batch metadata, never batch totals/other providers', async () => {
    const batch = Object.assign(new PayoutBatchEntity(), {
      id: B,
      status: PayoutBatchStatus.SUBMITTED,
      trigger: 0,
      network: 'stellar:testnet',
      totalAmount: '999999999999999999',
      opCount: 2,
      reconciliationStatus: ReconciliationStatus.PENDING,
      ...sensitive,
    });
    const own = Object.assign(new PayoutEntity(), {
      id: A,
      batchId: B,
      providerUserId: A,
      payoutWallet: 'own-wallet',
      amount: '9007199254740993',
      requestCount: 1,
      status: PayoutStatus.PENDING,
      createdAt: new Date(),
      batch,
    });
    const other = Object.assign(new PayoutEntity(), {
      ...own,
      id: B,
      providerUserId: B,
      payoutWallet: 'other-wallet',
    });
    const h = harness([], [own, other]);
    const response = await h.controller.payouts(userA, await queryDto());
    expect(response.data).toHaveLength(1);
    expect(response.data[0].amount).toBe('900719925.4740993');
    expect(response.pagination.totalRecords).toBe(1);
    const sql = h.queries[0].getSql();
    expect(sql).toContain('WHERE "payout"."provider_user_id" = $1');
    expect(sql).not.toContain('total_amount');
    expect(sql).not.toContain('op_count');
    assertSafeQuery(h.queries[0]);
    assertNoSecrets(response);
    const json = JSON.stringify(instanceToPlain(response));
    expect(json).not.toContain('other-wallet');
    expect(json).not.toContain('totalAmount');
    expect(json).not.toContain('providerUserId');
    const otherResponse = await h.controller.payouts(userB, await queryDto());
    expect(otherResponse.data.map((row) => row.payoutWallet)).toEqual([
      'other-wallet',
    ]);
  });

  it('aggregates exact amounts without floating-point, keeping unresolved/unverified separate', async () => {
    const h = harness();
    h.groups.set(A, [
      { ...evidence, amount: '9007199254740993', requestCount: '2' },
      { ...evidence, amount: '9007199254740993', requestCount: '3' },
      { ...reserved, amount: '11', requestCount: '1' },
      { ...paid, amount: '13', requestCount: '1' },
      {
        ...evidence,
        status: ServiceRequestStatus.SETTLE_FAILED,
        amount: '17',
        requestCount: '1',
      },
      {
        ...evidence,
        reconciliationStatus: ReconciliationStatus.PENDING,
        amount: '19',
        requestCount: '1',
      },
      { ...evidence, status: 100, amount: '23', requestCount: '1' },
      {
        ...evidence,
        status: ServiceRequestStatus.PROVIDER_FAILED,
        amount: '29',
        requestCount: '1',
      },
    ]);
    const summary = await h.controller.summary(userA);
    expect(instanceToPlain(summary)).toEqual({
      pending: { amount: '1801439850.9481986', requestCount: 5 },
      inPayout: { amount: '0.0000011', requestCount: 1 },
      paid: { amount: '0.0000013', requestCount: 1 },
      unresolved: { amount: '0.0000017', requestCount: 1 },
      unverified: { amount: '0.0000042', requestCount: 2 },
      notPayable: { amount: '0.0000029', requestCount: 1 },
      payoutsEnabled: false,
      payoutIntervalMs: 300000,
      nextScheduledAt: null,
    });
    expect(h.queries[0].getParameters()).toEqual({ providerUserId: A });
    expect(h.queries[0].getSql()).toContain(
      'SUM("request"."provider_amount")::text',
    );
    expect(h.queries[0].getSql()).not.toContain('JOIN "service"');
    assertSafeQuery(h.queries[0]);
    const empty = await h.controller.summary(userB);
    expect(empty.pending).toEqual({ amount: '0.0000000', requestCount: 0 });
    expect(empty.paid).toEqual({ amount: '0.0000000', requestCount: 0 });
    expect(empty.unresolved).toEqual({ amount: '0.0000000', requestCount: 0 });
    assertNoSecrets(empty);
  });

  it.each([Order.ASC, Order.DESC])(
    'uses bounded offset pagination and stable %s date/id ordering',
    async (order) => {
      const h = harness([receipt(), receipt(), receipt()]);
      const dto = await queryDto({ page: '2', limit: '1', order });
      const result = await h.service.findRequests(A, dto);
      expect(result.data).toHaveLength(1);
      expect(result.pagination).toMatchObject({
        totalRecords: 3,
        totalPages: 3,
        currentPage: 2,
        limit: 1,
      });
      const q = h.queries[0];
      expect(q.expressionMap.skip).toBe(1);
      expect(q.expressionMap.take).toBe(1);
      expect(q.expressionMap.orderBys).toEqual({
        'request.createdAt': order,
        'request.id': order,
      });
      await h.service.findPayouts(A, dto);
      expect(h.queries[1].expressionMap.orderBys).toEqual({
        'payout.createdAt': order,
        'payout.id': order,
      });
      expect(h.queries[1].expressionMap.skip).toBe(1);
    },
  );

  it('returns empty out-of-range pages without inventing records', async () => {
    const h = harness([receipt()]);
    const result = await h.service.findRequests(
      A,
      await queryDto({ page: '5', limit: '1' }),
    );
    expect(result.data).toEqual([]);
    expect(result.pagination.totalRecords).toBe(1);
  });
});

describe('earnings DTO boundary', () => {
  it.each([
    { page: '0' },
    { page: '-1' },
    { page: '1.5' },
    { page: 'NaN' },
    { page: '9007199254740991' },
    { limit: '0' },
    { limit: '101' },
    { limit: '1.1' },
    { limit: 'Infinity' },
    { order: 'DROP TABLE' },
    { order: 'desc' },
  ])('rejects invalid pagination %j', async (input) => {
    await expect(queryDto(input)).rejects.toMatchObject({ status: 422 });
  });

  it('defaults newest-first and strips all ownership overrides', async () => {
    const dto = await queryDto({ providerUserId: B, userId: B, serviceId: B });
    expect(dto).toMatchObject({ page: 1, order: Order.DESC });
    expect(dto).not.toHaveProperty('providerUserId');
    expect(dto).not.toHaveProperty('userId');
    expect(dto).not.toHaveProperty('serviceId');
    expect(dto.offset).toBe(0);
  });

  it('has explicit recursive response allowlists even if passed full sensitive objects', () => {
    const request = plainToInstance(EarningsRequestResDto, {
      id: A,
      ...sensitive,
      payer: 'payer',
      service: { ...sensitive },
    });
    const payout = plainToInstance(EarningsPayoutResDto, {
      id: A,
      ...sensitive,
      providerUserId: B,
      batch: {
        ...sensitive,
        totalAmount: '123',
        payouts: [{ providerUserId: B }],
      },
    });
    const summary = plainToInstance(EarningsSummaryResDto, {
      ...sensitive,
      treasurySecretKey: 'secret-key',
      pending: { amount: '0.0000000', requestCount: 0, ...sensitive },
    });
    for (const dto of [request, payout, summary]) {
      assertNoSecrets(dto);
      assertNoSecrets(instanceToPlain(dto));
    }
    expect(JSON.stringify(payout)).not.toContain('totalAmount');
    expect(JSON.stringify(payout)).not.toContain('providerUserId');
    expect(JSON.stringify(request)).not.toContain('payer');
    expect(JSON.stringify(summary)).not.toContain('treasurySecretKey');
  });
});
