import { Public } from '@/decorators/public.decorator';
import { Controller, Headers, Param, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { GatewayService } from './gateway.service';

@ApiTags('gateway')
@Controller({
  path: 'gateway/services',
  version: '1',
})
export class GatewayController {
  constructor(private readonly gatewayService: GatewayService) {}

  @Post(':slug/call')
  @Public()
  @ApiOperation({ summary: 'Call an active service with an x402 payment' })
  async call(
    @Param('slug') slug: string,
    @Req() request: Request,
    @Res() response: Response,
    @Headers('PAYMENT-SIGNATURE') paymentHeader?: string,
  ): Promise<void> {
    const result = await this.gatewayService.call(
      slug,
      request.body,
      paymentHeader,
    );

    for (const [name, value] of Object.entries(result.headers ?? {})) {
      response.setHeader(name, value);
    }
    response.status(result.status).json(result.body);
  }
}
