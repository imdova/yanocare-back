import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { Area } from '../areas/area.schema.js';
import type { StaffRole } from '../auth/staff-accounts.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { ReportsService } from '../reports/reports.service.js';
import type { Summary } from '../reports/summarise.js';
import {
  RecentActivityService,
  type Activity,
} from './recent-activity.service.js';
import { StaffTasksService, type StaffTask } from './staff-tasks.service.js';
import { TodayVisitsService, type TodayVisit } from './today-visits.service.js';

export interface OldestRequest {
  reference: string;
  since: string;
  area: LocalizedText | null;
  itemCount: number;
  attachmentCount: number;
}

export interface StaffHomeResponse {
  tasks: StaffTask[];
  /** Null for roles that do not work with patients. */
  operations: {
    /** The test or scan request that has waited longest for the team. */
    oldest: OldestRequest | null;
    visits: TodayVisit[];
    /** Test and scan requests of the last seven days. */
    week: Summary;
  } | null;
  /** Null for everyone but administrators, who may see who did what. */
  activity: Activity[] | null;
}

/** The first page: what waits, what happens today, and how the week went. */
@Injectable()
export class StaffHomeService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly tasks: StaffTasksService,
    private readonly visits: TodayVisitsService,
    private readonly activity: RecentActivityService,
    private readonly reports: ReportsService,
  ) {}

  async get(role: StaffRole): Promise<StaffHomeResponse> {
    const [tasks, operations, activity] = await Promise.all([
      this.tasks.list(role),
      role === 'operations' || role === 'admin' ? this.operations() : null,
      role === 'admin' ? this.activity.latest() : null,
    ]);
    return { tasks, operations, activity };
  }

  private async operations(): Promise<StaffHomeResponse['operations']> {
    const [oldest, visits, { total }] = await Promise.all([
      this.oldestRequest(),
      this.visits.list(),
      this.reports.lastDays(7),
    ]);
    return { oldest, visits, week: total };
  }

  private async oldestRequest(): Promise<OldestRequest | null> {
    const request = await this.connection
      .model<LabScanRequest>(LabScanRequest.name)
      .findOne({ status: { $in: ['submitted', 'in_review'] } })
      .sort({ statusSince: 1 })
      .lean();
    if (!request) return null;
    const area = await this.connection
      .model<Area>(Area.name)
      .findById(request.areaId)
      .lean();
    return {
      reference: request.reference,
      since: request.statusSince.toISOString(),
      area: area && { ar: area.nameAr, en: area.nameEn },
      itemCount: request.items.length,
      attachmentCount: request.attachmentCount,
    };
  }
}
