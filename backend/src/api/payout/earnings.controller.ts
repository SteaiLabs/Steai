import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

import type { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ApiAuth } from '@/common/decorators/http.decorators';
import type { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import type { Uuid } from '@/common/types/common.type';
import { EarningsPageReqDto } from './dto/earnings-page.req.dto';
import { EarningsPayoutResDto } from './dto/earnings-payout.res.dto';
import { EarningsRequestResDto } from './dto/earnings-request.res.dto';
import { EarningsSummaryResDto } from './dto/earnings-summary.res.dto';
import { EarningsService } from './earnings.service';

@ApiTags('provider-earnings')
@Controller({ path: 'provider/earnings', version: '1' })
export class EarningsController {
  constructor(private readonly earnings: EarningsService) {}

  @Get('summary')
  @Header('Cache-Control', 'no-store')
  @ApiAuth({
    type: EarningsSummaryResDto,
    summary: 'Get provider earnings summary',
  })
  summary(@CurrentUser() user: JwtPayloadType): Promise<EarningsSummaryResDto> {
    return this.earnings.summary(user.id as Uuid);
  }

  @Get('payouts')
  @Header('Cache-Control', 'no-store')
  @ApiAuth({
    type: EarningsPayoutResDto,
    summary: 'List provider payout items',
    isPaginated: true,
  })
  payouts(
    @CurrentUser() user: JwtPayloadType,
    @Query() reqDto: EarningsPageReqDto,
  ): Promise<OffsetPaginatedDto<EarningsPayoutResDto>> {
    return this.earnings.findPayouts(user.id as Uuid, reqDto);
  }

  @Get('requests')
  @Header('Cache-Control', 'no-store')
  @ApiAuth({
    type: EarningsRequestResDto,
    summary: 'List provider request earnings',
    isPaginated: true,
  })
  requests(
    @CurrentUser() user: JwtPayloadType,
    @Query() reqDto: EarningsPageReqDto,
  ): Promise<OffsetPaginatedDto<EarningsRequestResDto>> {
    return this.earnings.findRequests(user.id as Uuid, reqDto);
  }
}
