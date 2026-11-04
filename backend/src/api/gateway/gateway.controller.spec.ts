import { VersioningType, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { GatewayRequestController } from './gateway-request.controller';
import { GatewayController } from './gateway.controller';
import { GatewayService } from './gateway.service';
import { newResultToken } from './result-capability';

describe('gateway HTTP controllers', () => {
  let app: INestApplication;
  const gateway = { call: jest.fn(), getRequestStatus: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [GatewayController, GatewayRequestController],
      providers: [{ provide: GatewayService, useValue: gateway }],
    }).compile();
    app = module.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => jest.clearAllMocks());

  it('passes the two independent replay headers and returns the capability only as a header', async () => {
    const token = newResultToken();
    gateway.call.mockResolvedValue({
      status: 202,
      headers: {
        'X-Steai-Request-Id': 'request-id',
        'X-Steai-Result-Token': token,
        'Cache-Control': 'no-store',
      },
      body: { status: 'pending', charged: 'unknown' },
    });
    const response = await request(app.getHttpServer())
      .post('/v1/gateway/services/echo/call')
      .set('PAYMENT-SIGNATURE', 'signed-payment')
      .set('Idempotency-Key', 'retry-key')
      .set('X-Steai-Result-Token', token)
      .send({ x: 1 })
      .expect(202);
    expect(gateway.call).toHaveBeenCalledWith(
      'echo',
      { x: 1 },
      'signed-payment',
      { idempotencyKey: 'retry-key', resultToken: token },
    );
    expect(response.headers['x-steai-result-token']).toBe(token);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({ status: 'pending', charged: 'unknown' });
  });

  it('does not pass publicly obtainable payment auth to status-body authorization', async () => {
    gateway.getRequestStatus.mockResolvedValue({
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
      body: { status: 'settled', charged: true },
    });
    const response = await request(app.getHttpServer())
      .get('/v1/gateway/requests/request-id')
      .set('PAYMENT-SIGNATURE', 'public-onchain-auth')
      .expect(200);
    expect(gateway.getRequestStatus).toHaveBeenCalledWith(
      'request-id',
      undefined,
    );
    expect(response.body).not.toHaveProperty('result');
    const token = newResultToken();
    await request(app.getHttpServer())
      .get('/v1/gateway/requests/request-id')
      .set('X-Steai-Result-Token', token)
      .expect(200);
    expect(gateway.getRequestStatus).toHaveBeenLastCalledWith(
      'request-id',
      token,
    );
  });
});
