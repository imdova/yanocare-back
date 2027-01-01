import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  searchDoctorsSchema,
  slotsQuerySchema,
  type SearchDoctors,
  type SlotsQuery,
} from './appointments.schemas.js';
import {
  DoctorSearchService,
  type DoctorProfile,
  type DoctorResult,
} from './doctor-search.service.js';

@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctors: DoctorSearchService) {}

  @Get()
  @ApiOperation({ summary: 'Doctors with a free time, by what matters most' })
  search(
    @Query({ schema: searchDoctorsSchema }) query: SearchDoctors,
  ): Promise<DoctorResult[]> {
    return this.doctors.search(query);
  }

  @Get('practices/:id/slots')
  @ApiOperation({ summary: 'Free times of one doctor at one clinic' })
  slots(
    @Param('id', { schema: objectIdSchema }) id: string,
    @Query({ schema: slotsQuerySchema }) query: SlotsQuery,
  ): Promise<{ date: string; times: string[] }[]> {
    return this.doctors.slots(id, query);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'One doctor and the clinics they work at' })
  profile(
    @Param('slug', { schema: slugSchema }) slug: string,
  ): Promise<DoctorProfile> {
    return this.doctors.profile(slug);
  }
}
