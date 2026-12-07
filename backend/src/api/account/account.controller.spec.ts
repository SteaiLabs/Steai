import { Uuid } from '@/common/types/common.type';
import { Test, TestingModule } from '@nestjs/testing';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { UserResDto } from './dto/account.res.dto';

describe('AccountController', () => {
  let controller: AccountController;
  let userServiceValue: Partial<Record<keyof AccountService, jest.Mock>>;

  beforeEach(async () => {
    userServiceValue = {
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AccountController],
      providers: [{ provide: AccountService, useValue: userServiceValue }],
    }).compile();

    controller = module.get<AccountController>(AccountController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates current user lookup', async () => {
    const response = new UserResDto();
    userServiceValue.findOne!.mockResolvedValue(response);

    await expect(controller.getCurrentUser('user-id' as Uuid)).resolves.toBe(
      response,
    );
    expect(userServiceValue.findOne).toHaveBeenCalledWith('user-id');
  });
});
