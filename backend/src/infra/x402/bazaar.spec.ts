import type { PaymentRequirements } from '@x402/core/types';

import {
  bazaarResourceMetadata,
  buildBazaarExtension,
  buildDiscoveredResource,
} from './bazaar';

const service = {
  slug: 'echo',
  updatedAt: new Date('2026-11-03T00:00:00.000Z'),
  inputFormat: { message: 'hello' },
  outputFormat: { echoed: 'hello' },
  endpointUrl: 'https://private-provider.example',
  payoutWallet: 'PRIVATE',
};

const accepts: PaymentRequirements[] = [
  {
    scheme: 'exact',
    network: 'stellar:testnet',
    amount: '110000',
    asset: 'CUSDC',
    payTo: 'GTREASURY',
    maxTimeoutSeconds: 120,
    extra: { areFeesSponsored: true },
  },
];

describe('Bazaar declaration', () => {
  it('declares the concrete JSON POST input/output with a matching schema', () => {
    const { bazaar } = buildBazaarExtension(service);
    expect(bazaar.info).toEqual({
      input: {
        type: 'http',
        method: 'POST',
        bodyType: 'json',
        body: { message: 'hello' },
      },
      output: { type: 'json', example: { echoed: 'hello' } },
    });
    expect(bazaar.schema.required).toEqual(['input']);
    expect(bazaar.schema.properties.input.required).toEqual([
      'type',
      'method',
      'bodyType',
      'body',
    ]);
    expect(bazaar.schema.properties.input.properties.body).toEqual({
      type: 'object',
    });
    expect(bazaar).not.toHaveProperty('routeTemplate');
  });

  it('never mistakes descriptive format objects for validation rules', () => {
    const format = {
      type: 'object',
      properties: { message: { type: 'string' } },
    };
    const { bazaar } = buildBazaarExtension({ inputFormat: format });
    expect(bazaar.info.input.body).toEqual(format);
    expect(bazaar.schema.properties.input.properties.body).toEqual({
      type: 'object',
    });
    expect(bazaar.info.output.example).toEqual({});
  });

  it('keeps declarations small enough for HTTP headers, including UTF-8 examples', () => {
    const large = { data: '世'.repeat(1000) };
    const { bazaar } = buildBazaarExtension({
      inputFormat: large,
      outputFormat: large,
    });
    expect(bazaar.info.input.body).toEqual({});
    expect(bazaar.info.output.example).toEqual({});
    expect(large.data.length).toBe(1000);
  });

  it('returns spec resource fields and fee-sponsored requirements, not private entities', () => {
    const resource = buildDiscoveredResource(
      service,
      'https://api.example///',
      accepts,
    );
    expect(resource).toEqual({
      resource: 'https://api.example/v1/gateway/services/echo/call',
      type: 'http',
      x402Version: 2,
      accepts,
      lastUpdated: service.updatedAt.toISOString(),
      extensions: buildBazaarExtension(service),
    });
    expect(JSON.stringify(resource)).not.toContain('PRIVATE');
    expect(JSON.stringify(resource)).not.toContain('private-provider');
    expect(
      buildDiscoveredResource(
        { ...service, slug: 'test/a' },
        'https://api.example',
        accepts,
      ).resource,
    ).toContain('test%2Fa/call');
  });

  it('omits invalid optional resource labels without breaking discovery/payment', () => {
    expect(bazaarResourceMetadata('Echo', 'test')).toEqual({
      serviceName: 'Echo',
      tags: ['test'],
    });
    expect(bazaarResourceMetadata('x'.repeat(33), 'Tiếng Việt')).toEqual({});
    expect(bazaarResourceMetadata('bad\nname', '')).toEqual({});
    expect(bazaarResourceMetadata('x'.repeat(32))).toEqual({
      serviceName: 'x'.repeat(32),
    });
  });
});
