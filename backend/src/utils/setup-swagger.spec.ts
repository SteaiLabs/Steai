import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import setupSwagger from './setup-swagger';

describe('setupSwagger', () => {
  const getOrThrow = jest.fn((key: string) =>
    key === 'app.name' ? 'STEAI API (test)' : undefined,
  );
  const app = {
    get: jest.fn((token: unknown) =>
      token === ConfigService ? { getOrThrow } : undefined,
    ),
  } as unknown as INestApplication;
  const document = { openapi: '3.0.0' } as OpenAPIObject;

  let createDocument: jest.SpyInstance;
  let setup: jest.SpyInstance;

  beforeEach(() => {
    createDocument = jest
      .spyOn(SwaggerModule, 'createDocument')
      .mockReturnValue(document);
    setup = jest.spyOn(SwaggerModule, 'setup').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('titles the document with the configured app name', () => {
    setupSwagger(app);

    expect(getOrThrow).toHaveBeenCalledWith('app.name', { infer: true });
    const [, config] = createDocument.mock.calls[0];
    expect(config.info.title).toBe('STEAI API (test)');
    expect(config.components.securitySchemes).toHaveProperty('bearer');
  });

  it('serves the UI under /docs', () => {
    setupSwagger(app);

    expect(setup).toHaveBeenCalledWith('docs', app, document, {
      customSiteTitle: 'STEAI API (test)',
    });
  });
});
