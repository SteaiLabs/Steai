import { Uuid } from '@/common/types/common.type';
import { UserRole } from '@/constants/role.constant';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EntityNotFoundError, Repository } from 'typeorm';
import { AccountService } from './account.service';
import { UserResDto } from './dto/account.res.dto';
import { UserEntity } from './entities/user.entity';

describe('AccountService', () => {
  let service: AccountService;
  let userRepositoryValue: Partial<
    Record<keyof Repository<UserEntity>, jest.Mock>
  >;

  beforeEach(async () => {
    userRepositoryValue = {
      findOneByOrFail: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountService,
        {
          provide: getRepositoryToken(UserEntity),
          useValue: userRepositoryValue,
        },
      ],
    }).compile();

    service = module.get<AccountService>(AccountService);
  });

  it('returns the current user DTO without internal fields or posts', async () => {
    const id = 'user-id' as Uuid;
    const user = new UserEntity({
      id,
      walletAddress: 'Gwallet',
      role: UserRole.USER,
      createdBy: 'system',
    });
    userRepositoryValue.findOneByOrFail!.mockResolvedValue(user);

    const result = await service.findOne(id);

    expect(userRepositoryValue.findOneByOrFail).toHaveBeenCalledWith({ id });
    expect(result).toBeInstanceOf(UserResDto);
    expect(result).toMatchObject({
      id,
      walletAddress: 'Gwallet',
      role: UserRole.USER,
    });
    expect(result).not.toHaveProperty('createdBy');
    expect(result).not.toHaveProperty('posts');
  });

  it('propagates a missing user for the global not-found handler', async () => {
    const id = 'missing-user' as Uuid;
    const error = new EntityNotFoundError(UserEntity, { id });
    userRepositoryValue.findOneByOrFail!.mockRejectedValue(error);

    await expect(service.findOne(id)).rejects.toBe(error);
  });

  it('rejects an empty id before querying the repository', async () => {
    await expect(service.findOne('' as Uuid)).rejects.toThrow('id is required');
    expect(userRepositoryValue.findOneByOrFail).not.toHaveBeenCalled();
  });
});
