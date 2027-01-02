import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { RecentActivityService } from './recent-activity.service.js';
import { StaffHomeController } from './staff-home.controller.js';
import { StaffHomeService } from './staff-home.service.js';
import { StaffSearchController } from './staff-search.controller.js';
import { StaffSearchService } from './staff-search.service.js';
import { StaffTasksService } from './staff-tasks.service.js';
import { TodayVisitsService } from './today-visits.service.js';

/** Counts what the other areas keep. It owns no data and changes nothing. */
@Module({
  imports: [TeamRulesModule, AuditModule, AuthModule, ReportsModule],
  controllers: [StaffHomeController, StaffSearchController],
  providers: [
    StaffHomeService,
    StaffTasksService,
    TodayVisitsService,
    RecentActivityService,
    StaffSearchService,
  ],
})
export class StaffHomeModule {}
