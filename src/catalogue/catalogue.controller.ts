import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { slugSchema } from '../shared/slug.schema.js';
import {
  CatalogueService,
  type CatalogueItemResponse,
} from './catalogue.service.js';

const searchQuerySchema = z.object({ q: z.string().max(80) });

@Controller('catalogue')
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get('search')
  @ApiOperation({ summary: 'Find tests and scans by Arabic or English name' })
  search(
    @Query({ schema: searchQuerySchema })
    query: z.infer<typeof searchQuerySchema>,
  ): Promise<CatalogueItemResponse[]> {
    return this.catalogue.search(query.q);
  }

  @Get('items/:slug')
  @ApiOperation({ summary: 'One test or scan' })
  get(
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<CatalogueItemResponse> {
    return this.catalogue.get(slug);
  }
}
