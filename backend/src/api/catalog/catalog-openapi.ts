import type { ServiceCatalogResDto } from './dto/service-catalog.res.dto';

/** Formats remain provider-supplied documentation, not runtime validation rules. */
export function documentedJson(format: Record<string, unknown>) {
  const schemaLike =
    typeof format.$schema === 'string' ||
    ([
      'object',
      'array',
      'string',
      'number',
      'integer',
      'boolean',
      'null',
    ].includes(String(format.type)) &&
      ('properties' in format || 'items' in format || 'required' in format));
  return schemaLike
    ? { schema: format }
    : { schema: { type: 'object' }, example: format };
}

export function buildCatalogOpenApi(
  services: ServiceCatalogResDto[],
  appUrl: string,
) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'STEAI paid service catalog',
      version: '1.0.0',
      description:
        'Stellar Testnet USDC. Provider-supplied formats are documentation, not runtime schema guarantees. Only confirmed settlements return results; preserve a private result token for retries.',
    },
    servers: [{ url: appUrl.replace(/\/+$/, '') }],
    paths: Object.fromEntries(
      services.map((service) => [
        '/v1/gateway/services/' + encodeURIComponent(service.slug) + '/call',
        {
          post: {
            operationId: service.slug,
            summary: service.name,
            description: service.description,
            ...(service.category ? { tags: [service.category] } : {}),
            parameters: [
              {
                name: 'PAYMENT-SIGNATURE',
                in: 'header',
                required: false,
                schema: { type: 'string' },
                description:
                  'x402 v2 signed payment. Without it, the server returns 402 requirements.',
              },
              {
                name: 'Idempotency-Key',
                in: 'header',
                required: false,
                schema: { type: 'string', minLength: 1, maxLength: 100 },
                description:
                  'Retain the same key, input and result token for retries.',
              },
              {
                name: 'X-Steai-Result-Token',
                in: 'header',
                required: false,
                schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
                description:
                  'Private CSPRNG 32-byte canonical base64url capability. Generate before the first call. Never log it.',
              },
            ],
            requestBody: {
              required: true,
              content: {
                'application/json': documentedJson(service.inputFormat),
              },
            },
            responses: {
              '200': {
                description:
                  'Confirmed payment; provider JSON (or cached replay)',
                content: {
                  'application/json': documentedJson(service.outputFormat),
                },
              },
              '202': {
                description:
                  'Settlement pending; charged unknown. Retain token and poll request status. Do not pay again.',
              },
              '402': {
                description:
                  'x402 PaymentRequired with fee-inclusive accepts and Bazaar discovery',
                headers: {
                  'PAYMENT-REQUIRED': {
                    description: 'Base64-encoded x402 PaymentRequired',
                    schema: { type: 'string' },
                  },
                },
              },
              '409': {
                description:
                  'Replay authorization required, input conflict or request in progress',
              },
              '429': { description: 'Payer concurrency or rate limit' },
              '424': {
                description:
                  'Provider failed or timed out (body status provider_failed / provider_timeout); not charged',
              },
            },
            'x-payment-info': {
              protocol: 'x402',
              scheme: 'exact',
              network: service.network,
              asset: service.asset,
              price: service.price,
              fee: service.fee,
              totalPrice: service.totalPrice,
            },
          },
        },
      ]),
    ),
  };
}
