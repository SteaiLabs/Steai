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
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { CreateServiceReqDto } from './dto/create-service.req.dto';
import { ServiceResDto } from './dto/service.res.dto';
import { UpdateServiceReqDto } from './dto/update-service.req.dto';
import { ProviderServiceService } from './provider-service.service';

@ApiTags('provider-services')
@Controller({
  path: 'provider/services',
  version: '1',
})
export class ProviderServiceController {
  constructor(private readonly providerService: ProviderServiceService) {}

  @Post()
  @ApiAuth({
    type: ServiceResDto,
    summary: 'Create a provider service',
    statusCode: 201,
  })
  async create(
    @CurrentUser() userToken: JwtPayloadType,
    @Body() reqDto: CreateServiceReqDto,
  ): Promise<ServiceResDto> {
    return await this.providerService.create(userToken.id as Uuid, reqDto);
  }

  @Get()
  @ApiAuth({
    type: ServiceResDto,
    summary: 'List provider services',
    isPaginated: true,
  })
  async findMany(
    @CurrentUser() userToken: JwtPayloadType,
    @Query() reqDto: PageOptionsDto,
  ): Promise<OffsetPaginatedDto<ServiceResDto>> {
    return await this.providerService.findMany(userToken.id as Uuid, reqDto);
  }

  @Get(':id')
  @ApiAuth({ type: ServiceResDto, summary: 'Get a provider service' })
  @ApiParam({ name: 'id', type: 'String' })
  async findOne(
    @CurrentUser() userToken: JwtPayloadType,
    @Param('id', ParseUUIDPipe) id: Uuid,
  ): Promise<ServiceResDto> {
    return await this.providerService.findOne(userToken.id as Uuid, id);
  }

  @Patch(':id')
  @ApiAuth({ type: ServiceResDto, summary: 'Update a provider service' })
  @ApiParam({ name: 'id', type: 'String' })
  async update(
    @CurrentUser() userToken: JwtPayloadType,
    @Param('id', ParseUUIDPipe) id: Uuid,
    @Body() reqDto: UpdateServiceReqDto,
  ): Promise<ServiceResDto> {
    return await this.providerService.update(userToken.id as Uuid, id, reqDto);
  }

  @Delete(':id')
  @ApiAuth({ summary: 'Delete a provider service', statusCode: 204 })
  @ApiParam({ name: 'id', type: 'String' })
  async remove(
    @CurrentUser() userToken: JwtPayloadType,
    @Param('id', ParseUUIDPipe) id: Uuid,
  ): Promise<void> {
    await this.providerService.remove(userToken.id as Uuid, id);
  }

  @Post(':id/publish')
  @ApiAuth({ type: ServiceResDto, summary: 'Publish a provider service' })
  @ApiParam({ name: 'id', type: 'String' })
  async publish(
    @CurrentUser() userToken: JwtPayloadType,
    @Param('id', ParseUUIDPipe) id: Uuid,
  ): Promise<ServiceResDto> {
    return await this.providerService.publish(userToken.id as Uuid, id);
  }
}
