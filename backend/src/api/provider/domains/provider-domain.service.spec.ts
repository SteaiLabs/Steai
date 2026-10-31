import { ConfigService } from '@nestjs/config';

import type { Uuid } from '@/common/types/common.type';
import type { AllConfigType } from '@/config/config.type';
import {
  ProviderDomainEntity,
  ProviderDomainStatus,
} from '../entities/provider-domain.entity';
import { ProviderDomainService } from './provider-domain.service';

const userId = '11111111-1111-4111-8111-111111111111' as Uuid;
const domainId = '22222222-2222-4222-8222-222222222222' as Uuid;

function createService(domain: Partial<ProviderDomainEntity>) {
  const entity = new ProviderDomainEntity({
    id: domainId,
    userId,
    host: 'localhost:4000',
    verificationToken: 'token-123',
    status: ProviderDomainStatus.PENDING,
    ...domain,
  });
  const repository = {
    findOne: jest.fn().mockResolvedValue(entity),
    save: jest.fn().mockImplementation(async (value) => value),
  };
  const configService = {
    get: jest.fn(() => true),
  } as unknown as ConfigService<AllConfigType>;

  return {
    entity,
    repository,
    service: new ProviderDomainService(repository as never, configService),
  };
}

describe('ProviderDomainService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('verifies a matching well-known token', async () => {
    const { entity, service } = createService({});
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(`steai-verification=${entity.verificationToken}\n`, {
        status: 200,
      }),
    );

    const result = await service.verify(userId, domainId);

    expect(result.status).toBe(ProviderDomainStatus.VERIFIED);
    expect(entity.status).toBe(ProviderDomainStatus.VERIFIED);
  });

  it('rejects a mismatched token', async () => {
    const { entity, service } = createService({});
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response('steai-verification=wrong', { status: 200 }),
      );

    await expect(service.verify(userId, domainId)).rejects.toThrow(
      'Verification token did not match',
    );
    expect(entity.status).toBe(ProviderDomainStatus.FAILED);
  });

  it('rejects redirects', async () => {
    const { entity, service } = createService({});
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: 'http://attacker.example' },
      }),
    );

    await expect(service.verify(userId, domainId)).rejects.toThrow(
      'must not redirect',
    );
    expect(entity.status).toBe(ProviderDomainStatus.FAILED);
  });
});
