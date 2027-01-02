import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { z } from 'zod';
import { AreasService } from '../areas/areas.service.js';
import { auditGroups, type AuditGroup } from '../audit/audit-log.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import { serviceStates } from '../care-services/service-state.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  saveHoursSchema,
  saveLimitsSchema,
  type SaveHours,
  type SaveLimits,
} from '../team-rules/team-rules.schemas.js';
import {
  TeamRulesService,
  type TeamRulesResponse,
} from '../team-rules/team-rules.service.js';
import { AuditTrailService, type Trail } from './audit-trail.service.js';
import {
  PlatformOverviewService,
  type PlatformOverview,
} from './platform-overview.service.js';

const setStateSchema = z
  .strictObject({
    /** Leave out to set the default of every other area. */
    area: slugSchema.optional(),
    /** `null` gives an area the default state again. */
    state: z.enum(serviceStates).nullable(),
  })
  .refine(({ area, state }) => area || state, { path: ['state'] });
const setActiveSchema = z.strictObject({ active: z.boolean() });
const logQuerySchema = z.strictObject({
  group: z
    .enum(Object.keys(auditGroups) as [AuditGroup, ...AuditGroup[]])
    .optional(),
  /** One person. */
  by: objectIdSchema.optional(),
  /** Only older entries than this moment. */
  before: z.iso.datetime().optional(),
});
type LogQuery = z.infer<typeof logQuerySchema>;

/** What is open, where, and who changed it. */
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class SettingsController {
  constructor(
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly audit: AuditService,
    private readonly overview: PlatformOverviewService,
    private readonly rules: TeamRulesService,
    private readonly trail: AuditTrailService,
  ) {}

  @Put('service-states/:slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Open or close a service, everywhere or in an area',
  })
  async setState(
    @CurrentUser() admin: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Body({ schema: setStateSchema })
    { area, state }: z.infer<typeof setStateSchema>,
  ): Promise<void> {
    await this.services.setState(slug, area, state);
    const where = area ?? 'all';
    await this.audit.record(
      admin._id,
      'service_changed',
      `${slug} ${where} ${state ?? 'default'}`,
    );
  }

  @Put('areas/:slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Open or close an area' })
  async setArea(
    @CurrentUser() admin: UserDocument,
    @Param('slug', { schema: slugSchema }) slug: string,
    @Body({ schema: setActiveSchema })
    { active }: z.infer<typeof setActiveSchema>,
  ): Promise<void> {
    await this.areas.setActive(slug, active);
    await this.audit.record(
      admin._id,
      'area_changed',
      `${slug} ${active ? 'open' : 'closed'}`,
    );
  }

  @Get('overview')
  @ApiOperation({ summary: 'Services and areas, and what is ready for them' })
  getOverview(): Promise<PlatformOverview> {
    return this.overview.get();
  }

  @Get('team-rules')
  @ApiOperation({ summary: 'When the team works, and how long it may take' })
  teamRules(): Promise<TeamRulesResponse> {
    return this.rules.get();
  }

  @Put('team-rules/hours')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change the working hours and days off' })
  async saveHours(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: saveHoursSchema }) body: SaveHours,
  ): Promise<void> {
    await this.rules.saveHours(body);
    await this.audit.record(admin._id, 'rules_changed', 'hours');
  }

  @Put('team-rules/limits')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change when something is late' })
  async saveLimits(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: saveLimitsSchema }) body: SaveLimits,
  ): Promise<void> {
    await this.rules.saveLimits(body);
    await this.audit.record(admin._id, 'rules_changed', 'limits');
  }

  @Get('audit')
  @ApiOperation({ summary: 'Who opened or changed what, page by page' })
  log(@Query({ schema: logQuerySchema }) query: LogQuery): Promise<Trail> {
    return this.trail.page(query);
  }
}
