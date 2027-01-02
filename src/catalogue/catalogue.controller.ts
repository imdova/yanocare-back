import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { slugSchema } from '../shared/slug.schema.js';
import { catalogueKinds } from './catalogue-item.schema.js';
import {
  CatalogueService,
  type CatalogueItemResponse,
  type ListedItem,
} from './catalogue.service.js';

const listQuerySchema = z.object({ kind: z.enum(catalogueKinds) });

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

  @Get('items')
  @ApiOperation({ summary: 'Every test or every scan, by Arabic name' })
  list(
    @Query({ schema: listQuerySchema })
    { kind }: z.infer<typeof listQuerySchema>,
  ): Promise<ListedItem[]> {
    return this.catalogue.list(kind);
  }

  @Get('items/:slug')
  @ApiOperation({ summary: 'One test or scan' })
  get(
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<CatalogueItemResponse> {
    return this.catalogue.get(slug);
  }
}
