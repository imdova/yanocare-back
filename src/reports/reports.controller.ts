import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { ReportsService, type Report } from './reports.service.js';

const daysSchema = z
  .enum(['7', '30', '90'])
  .default('30')
  .transform((days) => Number(days));

@Controller('reports')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'finance', 'admin')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Coverage, speed and accuracy, by area' })
  get(@Query('days', { schema: daysSchema }) days: number): Promise<Report> {
    return this.reports.lastDays(days);
  }
}
