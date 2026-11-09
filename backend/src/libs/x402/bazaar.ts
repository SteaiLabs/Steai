import type { PaymentRequirements, ResourceInfo } from '@x402/core/types';

/** Stored formats describe examples, not runtime-enforced JSON Schema. */
type ServiceFormats = {
  inputFormat?: Record<string, unknown>;
  outputFormat?: Record<string, unknown>;
};

// Declarations also travel in PAYMENT-REQUIRED. Do not let large provider
// examples make the HTTP header unusable; the full formats remain in REST.
const MAX_EXAMPLE_BYTES = 2_048;

function boundedExample(value: Record<string, unknown> = {}) {
  return Buffer.byteLength(JSON.stringify(value), 'utf8') <= MAX_EXAMPLE_BYTES
    ? value
    : {};
}

/** x402 v2 Bazaar declaration for one concrete paid service URL. */
export function buildBazaarExtension(service: ServiceFormats) {
  return {
    bazaar: {
      info: {
        input: {
          type: 'http' as const,
          method: 'POST' as const,
          bodyType: 'json' as const,
          body: boundedExample(service.inputFormat),
        },
        output: {
          type: 'json' as const,
          example: boundedExample(service.outputFormat),
        },
      },
      schema: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        properties: {
          input: {
            type: 'object',
            properties: {
              type: { type: 'string', const: 'http' },
              method: { type: 'string', const: 'POST' },
              bodyType: { type: 'string', const: 'json' },
              body: { type: 'object' },
            },
            required: ['type', 'method', 'bodyType', 'body'],
            additionalProperties: false,
          },
          output: {
            type: 'object',
            properties: {
              type: { type: 'string', const: 'json' },
              example: { type: 'object' },
            },
            required: ['type', 'example'],
            additionalProperties: false,
          },
        },
        required: ['input'],
        additionalProperties: false,
      },
    },
  };
}

/** Optional discovery labels follow the Bazaar spec's printable-ASCII limits. */
export function bazaarResourceMetadata(
  name: string,
  category?: string,
): Pick<ResourceInfo, 'serviceName' | 'tags'> {
  const validLabel = (value: string) => /^[\x20-\x7e]{1,32}$/.test(value);
  return {
    ...(validLabel(name) ? { serviceName: name } : {}),
    ...(category && validLabel(category) ? { tags: [category] } : {}),
  };
}

export function buildDiscoveredResource(
  service: ServiceFormats & { slug: string; updatedAt: Date },
  appUrl: string,
  accepts: PaymentRequirements[],
) {
  return {
    resource: `${appUrl.replace(/\/+$/, '')}/v1/gateway/services/${encodeURIComponent(service.slug)}/call`,
    type: 'http' as const,
    x402Version: 2 as const,
    accepts,
    lastUpdated: service.updatedAt.toISOString(),
    extensions: buildBazaarExtension(service),
  };
}
