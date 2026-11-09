import { buildCatalogOpenApi, documentedJson } from './catalog-openapi';
import { ServiceCatalogResDto } from './dto/service-catalog.res.dto';

describe('OpenAPI catalog', () => {
  const service = {
    id: 'service-id',
    updatedAt: '2026-01-01T00:00:00.000Z',
    stats: { successfulCalls30d: 0, successRate30d: null, lastSuccessAt: null },
    callUrl: 'https://example.com/v1/gateway/services/echo/call',
    slug: 'echo',
    name: 'Echo',
    description: 'test',
    category: 'test',
    inputFormat: { message: 'hello' },
    outputFormat: { echoed: 'hello' },
    network: 'stellar:testnet',
    asset: 'USDC',
    price: '0.01',
    fee: '0.001',
    totalPrice: '0.011',
  } as ServiceCatalogResDto;
  it('describes each concrete paid endpoint and keeps all security headers', () => {
    const doc = buildCatalogOpenApi([service], 'https://example.com/');
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.servers).toEqual([{ url: 'https://example.com' }]);
    const operation = doc.paths['/v1/gateway/services/echo/call'].post;
    expect(operation.parameters.map((p) => p.name)).toEqual([
      'PAYMENT-SIGNATURE',
      'Idempotency-Key',
      'X-Steai-Result-Token',
    ]);
    expect(operation['x-payment-info'].totalPrice).toBe('0.011');
    expect(operation.requestBody.content['application/json']).toEqual({
      schema: { type: 'object' },
      example: { message: 'hello' },
    });
    expect(operation.responses).toHaveProperty('202');
    expect(buildCatalogOpenApi([], 'https://example.com').paths).toEqual({});
  });
  it('preserves documented schemas without interpreting ordinary examples as schemas', () => {
    const schema = {
      type: 'object',
      properties: { message: { type: 'string' } },
    };
    expect(documentedJson(schema)).toEqual({ schema });
    expect(documentedJson({ type: 'search', query: 'hello' })).toHaveProperty(
      'example',
    );
  });
});
