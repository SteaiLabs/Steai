import {
  Controller,
  Get,
  Header,
  Query,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { Public } from '@/common/decorators/access.decorators';
import { DiscoveryService } from './discovery.service';
import { DiscoveryQueryReqDto } from './dto/discovery-query.req.dto';

@ApiTags('catalog')
@Controller({ path: 'discovery', version: VERSION_NEUTRAL })
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get('resources')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'x402 v2 Bazaar resources (limit/offset pagination)',
  })
  resources(@Query() query: DiscoveryQueryReqDto) {
    return this.discovery.resources(query);
  }
}
