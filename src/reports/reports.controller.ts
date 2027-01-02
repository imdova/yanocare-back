import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { periodDays, type PeriodDays } from './period.js';
import { ReportsService, type Report } from './reports.service.js';

const daysSchema = z.coerce.number().pipe(z.literal(periodDays)).default(30);

@Controller('reports')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'finance', 'admin')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOperation({
    summary: 'Coverage, speed and accuracy, by area, place and service',
  })
  get(
    @Query('days', { schema: daysSchema }) days: PeriodDays,
  ): Promise<Report> {
    return this.reports.lastDays(days);
  }
}
