import type { JwtPayloadType } from '@/api/auth/types/jwt-payload.type';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ApiAuth } from '@/common/decorators/http.decorators';
import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { Uuid } from '@/common/types/common.type';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { CreateProviderDomainReqDto } from './dto/create-provider-domain.req.dto';
import { ProviderDomainResDto } from './dto/provider-domain.res.dto';
import { ProviderDomainService } from './provider-domain.service';

@ApiTags('provider-domains')
@Controller({
  path: 'provider/domains',
  version: '1',
})
export class ProviderDomainController {
  constructor(private readonly domainService: ProviderDomainService) {}

  @Post()
  @ApiAuth({
    type: ProviderDomainResDto,
    summary: 'Create a provider domain verification request',
    statusCode: 201,
  })
  async create(
    @CurrentUser() userToken: JwtPayloadType,
    @Body() reqDto: CreateProviderDomainReqDto,
  ): Promise<ProviderDomainResDto> {
    return await this.domainService.create(userToken.id as Uuid, reqDto);
  }

  @Get()
  @ApiAuth({
    type: ProviderDomainResDto,
    summary: 'List provider domains',
    isPaginated: true,
  })
  async findMany(
    @CurrentUser() userToken: JwtPayloadType,
    @Query() reqDto: PageOptionsDto,
  ): Promise<OffsetPaginatedDto<ProviderDomainResDto>> {
    return await this.domainService.findMany(userToken.id as Uuid, reqDto);
  }

  @Delete(':id')
  @ApiAuth({
    summary: 'Delete a provider domain',
    statusCode: 204,
    errorResponses: [400, 401, 403, 404, 409, 500],
  })
  @ApiParam({ name: 'id', type: 'String' })
  async remove(
    @CurrentUser() userToken: JwtPayloadType,
    @Param('id', ParseUUIDPipe) id: Uuid,
  ): Promise<void> {
    await this.domainService.remove(userToken.id as Uuid, id);
  }

  @Post(':id/verify')
  @ApiAuth({
    type: ProviderDomainResDto,
    summary: 'Verify provider domain ownership',
  })
  @ApiParam({ name: 'id', type: 'String' })
  async verify(
    @CurrentUser() userToken: JwtPayloadType,
    @Param('id', ParseUUIDPipe) id: Uuid,
  ): Promise<ProviderDomainResDto> {
    return await this.domainService.verify(userToken.id as Uuid, id);
  }
}
