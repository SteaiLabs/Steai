import { ApiPublic } from '@/common/decorators/http.decorators';
import { StellarService } from '@/infra/stellar/stellar.service';
import { X402Service } from '@/infra/x402/x402.service';
import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GatewayInfoResDto } from './dto/gateway-info.res.dto';

@ApiTags('gateway')
@Controller({
  path: 'gateway/info',
  version: '1',
})
export class GatewayInfoController {
  constructor(
    private readonly x402Service: X402Service,
    private readonly stellarService: StellarService,
  ) {}

  @Get()
  @ApiPublic({
    type: GatewayInfoResDto,
    summary: 'Get gateway payment configuration',
  })
  getInfo(): GatewayInfoResDto {
    return {
      network: this.x402Service.network,
      treasuryAddress: this.x402Service.gatewayTreasuryAddress ?? null,
      signingPublicKey: this.x402Service.gatewayPublicSigningKey || null,
      platformFeeBps: this.x402Service.platformFeeBps,
      paymentAsset: this.stellarService.usdcContractId,
      status: this.x402Service.isAvailable() ? 'available' : 'unavailable',
    };
  }
}
