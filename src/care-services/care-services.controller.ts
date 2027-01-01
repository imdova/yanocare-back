import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { areaQuerySchema, type AreaQuery } from './care-services.schemas.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  CareServicesService,
  type CareServiceResponse,
} from './care-services.service.js';

@Controller('services')
export class CareServicesController {
  constructor(private readonly services: CareServicesService) {}

  @Get()
  @ApiOperation({ summary: 'Services shown to patients, in display order' })
  list(
    @Query({ schema: areaQuerySchema }) query: AreaQuery,
  ): Promise<CareServiceResponse[]> {
    return this.services.listPublic(query.area);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'One service and whether it can be booked' })
  get(
    @Param('slug', { schema: slugSchema }) slug: string,
    @Query({ schema: areaQuerySchema }) query: AreaQuery,
  ): Promise<CareServiceResponse> {
    return this.services.getPublic(slug, query.area);
  }
}
