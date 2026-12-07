import { Public } from '@/common/decorators/access.decorators';
import { ApiPublic } from '@/common/decorators/http.decorators';
import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { CatalogCategoryResDto } from './dto/catalog-category.res.dto';

@ApiTags('catalog')
@Controller({ path: 'catalog', version: '1' })
export class CatalogFormatsController {
  constructor(private readonly catalog: CatalogService) {}
  @Get('openapi.json')
  @Public()
  @ApiOperation({ summary: 'Dynamic OpenAPI 3.1 paid service catalog' })
  openapi() {
    return this.catalog.openapi();
  }

  @Get('categories')
  @ApiPublic({
    type: CatalogCategoryResDto,
    isArray: true,
    summary: 'List active service categories',
  })
  categories(): Promise<CatalogCategoryResDto[]> {
    return this.catalog.categories();
  }
}
