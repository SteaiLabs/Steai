import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ApiAuth } from '@/common/decorators/http.decorators';
import { Uuid } from '@/common/types/common.type';
import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AccountService } from './account.service';
import { UserResDto } from './dto/account.res.dto';

@ApiTags('users')
@Controller({
  path: 'users',
  version: '1',
})
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  @ApiAuth({
    type: UserResDto,
    summary: 'Get current user',
  })
  @Get('me')
  async getCurrentUser(@CurrentUser('id') userId: Uuid): Promise<UserResDto> {
    return await this.accountService.findOne(userId);
  }
}
