import { Controller, Get, Headers, Param, Res } from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { Public } from '@/common/decorators/access.decorators';
import { GatewayRequestStatusResDto } from './dto/gateway-request-status.res.dto';
import { GatewayService } from './gateway.service';
import { RESULT_TOKEN_HEADER } from './result-capability';

@ApiTags('gateway')
@Controller({ path: 'gateway/requests', version: '1' })
export class GatewayRequestController {
  constructor(private readonly gateway: GatewayService) {}

  @Get(':requestId')
  @Public()
  @ApiOperation({
    summary:
      'Payment status; provider result requires an off-chain result capability',
  })
  @ApiHeader({
    name: RESULT_TOKEN_HEADER,
    required: false,
    description:
      'Canonical base64url 32-byte result capability. Signed payment auth alone never grants body access.',
  })
  @ApiOkResponse({ type: GatewayRequestStatusResDto })
  async status(
    @Param('requestId') requestId: string,
    @Res() response: Response,
    @Headers(RESULT_TOKEN_HEADER) token?: string,
  ): Promise<void> {
    const result = await this.gateway.getRequestStatus(requestId, token);
    for (const [name, value] of Object.entries(result.headers ?? {}))
      response.setHeader(name, value);
    response.status(result.status).json(result.body);
  }
}
