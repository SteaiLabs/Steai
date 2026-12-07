import { Public } from '@/common/decorators/access.decorators';
import { Controller, Headers, Param, Post, Req, Res } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { GatewayService } from './gateway.service';
import { RESULT_TOKEN_HEADER } from './result-capability';

@ApiTags('gateway')
@Controller({
  path: 'gateway/services',
  version: '1',
})
export class GatewayController {
  constructor(private readonly gatewayService: GatewayService) {}

  @Post(':slug/call')
  @Public()
  @ApiOperation({
    summary:
      'Call a service; replaying provider bodies requires an off-chain result capability',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      '1–100 visible ASCII characters; scoped to payer/network/service and canonical request body.',
  })
  @ApiHeader({
    name: RESULT_TOKEN_HEADER,
    required: false,
    description:
      'Use a CSPRNG-generated 32-byte canonical base64url token before the first call to survive a lost response; generated and returned if omitted.',
  })
  async call(
    @Param('slug') slug: string,
    @Req() request: Request,
    @Res() response: Response,
    @Headers('PAYMENT-SIGNATURE') paymentHeader?: string,
    @Headers('Idempotency-Key') idempotencyKey?: string,
    @Headers(RESULT_TOKEN_HEADER) resultToken?: string,
  ): Promise<void> {
    const result = await this.gatewayService.call(
      slug,
      request.body,
      paymentHeader,
      { idempotencyKey, resultToken },
    );

    for (const [name, value] of Object.entries(result.headers ?? {})) {
      response.setHeader(name, value);
    }
    response.status(result.status).json(result.body);
  }
}
