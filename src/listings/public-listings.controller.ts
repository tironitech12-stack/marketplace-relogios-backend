import { Controller, Get, Param, Query } from '@nestjs/common';
import { ListListingsQueryDto } from './dto/list-listings-query.dto';
import { PublicListingsService } from './public-listings.service';

@Controller('listings')
export class PublicListingsController {
  constructor(private readonly listings: PublicListingsService) {}

  @Get()
  list(@Query() query: ListListingsQueryDto) {
    return this.listings.list(query);
  }

  @Get(':slug')
  get(@Param('slug') slug: string) {
    return this.listings.getBySlug(slug);
  }
}
