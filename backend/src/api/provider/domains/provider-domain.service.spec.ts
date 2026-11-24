import { ConfigService } from '@nestjs/config';

import type { Uuid } from '@/common/types/common.type';
import type { AllConfigType } from '@/config/config.type';
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  ProviderDomainEntity,
  ProviderDomainStatus,
} from '../entities/provider-domain.entity';
import { ServiceEntity } from '../entities/service.entity';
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
  const manager = {
    findOne: jest.fn().mockResolvedValue(entity),
    find: jest.fn().mockResolvedValue([]),
    delete: jest.fn(),
  };
  const repository = {
    manager: { transaction: jest.fn((fn) => fn(manager)) },
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    findOne: jest.fn().mockResolvedValue(entity),
    save: jest.fn().mockImplementation(async (value) => value),
  };
  const configService = {
    get: jest.fn(() => true),
  } as unknown as ConfigService<AllConfigType>;

  return {
    entity,
    manager,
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

  it.each([
    ProviderDomainStatus.PENDING,
    ProviderDomainStatus.FAILED,
    ProviderDomainStatus.VERIFIED,
  ])('deletes an unused owned domain in status %i', async (status) => {
    const { service, manager } = createService({ status });
    await service.remove(userId, domainId);
    expect(manager.findOne).toHaveBeenCalledWith(
      ProviderDomainEntity,
      expect.objectContaining({ where: { id: domainId, userId } }),
    );
    expect(manager.delete).toHaveBeenCalledWith(ProviderDomainEntity, {
      id: domainId,
      userId,
    });
    if (status !== ProviderDomainStatus.VERIFIED)
      expect(manager.find).not.toHaveBeenCalled();
  });

  it('returns 404 when the domain is not owned or already removed', async () => {
    const { service, manager } = createService({});
    manager.findOne.mockResolvedValue(null);
    await expect(service.remove(userId, domainId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('blocks removal with the slugs using the verified host, including its port', async () => {
    const { service, manager } = createService({
      status: ProviderDomainStatus.VERIFIED,
    });
    manager.find.mockResolvedValue([
      { slug: 'echo', endpointUrl: 'http://LOCALHOST:4000/run' },
      { slug: 'other', endpointUrl: 'http://localhost:4001/run' },
    ]);
    const removal = service.remove(userId, domainId);
    await expect(removal).rejects.toBeInstanceOf(ConflictException);
    await expect(removal).rejects.toThrow('Domain is used by services: echo.');
    expect(manager.find).toHaveBeenCalledWith(
      ServiceEntity,
      expect.objectContaining({ where: { userId } }),
    );
    expect(manager.delete).not.toHaveBeenCalled();
  });

  it('does not recreate a deleted domain on late verification', async () => {
    const { entity, repository, service } = createService({});
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response('steai-verification=' + entity.verificationToken),
      );
    repository.update.mockResolvedValue({ affected: 0 });
    await expect(service.verify(userId, domainId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.save).not.toHaveBeenCalled();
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
