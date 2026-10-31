import { PageOptionsDto } from '@/common/dto/offset-pagination/page-options.dto';
import { OffsetPaginatedDto } from '@/common/dto/offset-pagination/paginated.dto';
import { ApiPublic } from '@/decorators/http.decorators';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiParam, ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { ServiceCatalogResDto } from './dto/service-catalog.res.dto';

@ApiTags('services')
@Controller({
  path: 'services',
  version: '1',
})
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @ApiPublic({
    type: ServiceCatalogResDto,
    summary: 'List active services',
    isPaginated: true,
  })
  async findMany(
    @Query() reqDto: PageOptionsDto,
  ): Promise<OffsetPaginatedDto<ServiceCatalogResDto>> {
    return await this.catalogService.findMany(reqDto);
  }

  @Get(':slug')
  @ApiPublic({ type: ServiceCatalogResDto, summary: 'Get an active service' })
  @ApiParam({ name: 'slug', type: 'String' })
  async findOne(@Param('slug') slug: string): Promise<ServiceCatalogResDto> {
    return await this.catalogService.findOne(slug);
  }
}
