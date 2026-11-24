import type { Uuid } from '@/common/types/common.type';
import { NotFoundException } from '@nestjs/common';
import { ServiceEntity } from '../entities/service.entity';
import { ProviderServiceService } from './provider-service.service';

const userId = '11111111-1111-4111-8111-111111111111' as Uuid;
const id = '22222222-2222-4222-8222-222222222222' as Uuid;

function setup(entity: ServiceEntity | null) {
  const repository = {
    findOne: jest.fn().mockResolvedValue(entity),
    softRemove: jest.fn(),
  };
  const service = new ProviderServiceService(
    repository as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { repository, service };
}

describe('ProviderServiceService.remove', () => {
  it('soft-deletes the owned service without changing its slug', async () => {
    const entity = new ServiceEntity({ id, userId, slug: 'echo' });
    const { repository, service } = setup(entity);
    await service.remove(userId, id);
    expect(repository.findOne).toHaveBeenCalledWith({ where: { id, userId } });
    expect(repository.softRemove).toHaveBeenCalledWith(
      expect.objectContaining({ id, slug: 'echo', updatedBy: userId }),
    );
  });

  it('returns 404 if the service is missing, deleted or not owned', async () => {
    const { repository, service } = setup(null);
    await expect(service.remove(userId, id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.softRemove).not.toHaveBeenCalled();
  });
});
