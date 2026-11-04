import { Uuid } from '@/common/types/common.type';
import { Test, TestingModule } from '@nestjs/testing';
import { UserResDto } from './dto/user.res.dto';
import { UserController } from './user.controller';
import { UserService } from './user.service';

describe('UserController', () => {
  let controller: UserController;
  let userServiceValue: Partial<Record<keyof UserService, jest.Mock>>;

  beforeEach(async () => {
    userServiceValue = {
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [{ provide: UserService, useValue: userServiceValue }],
    }).compile();

    controller = module.get<UserController>(UserController);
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
