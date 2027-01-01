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
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import {
  CareServicesService,
  type ServiceSettings,
} from '../care-services/care-services.service.js';
import { serviceStates } from '../care-services/service-state.js';
import { slugSchema } from '../shared/slug.schema.js';

const setStateSchema = z
  .strictObject({
    /** Leave out to set the default of every other area. */
    area: slugSchema.optional(),
    /** `null` gives an area the default state again. */
    state: z.enum(serviceStates).nullable(),
  })
  .refine(({ area, state }) => area || state, { path: ['state'] });
const setActiveSchema = z.strictObject({ active: z.boolean() });
const entitySchema = z.string().trim().max(80).optional();

/** What is open, where, and who changed it. */
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class SettingsController {
  constructor(
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  @Get('service-states')
  @ApiOperation({ summary: 'The state of every service, by area' })
  states(): Promise<ServiceSettings[]> {
    return this.services.listSettings();
  }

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

  @Get('areas')
  @ApiOperation({ summary: 'Every area, open or closed' })
  allAreas() {
    return this.areas.listAll();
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

  @Get('audit')
  @ApiOperation({ summary: 'Who opened or changed what' })
  async log(@Query('entity', { schema: entitySchema }) entity?: string) {
    const entries = await this.audit.list(...(entity ? [entity] : []));
    const emails = await this.users.emailsOf(
      entries.map(({ actorUserId }) => actorUserId),
    );
    return entries.map(({ actorUserId, ...entry }) => ({
      ...entry,
      email: emails.get(actorUserId.toString()) || null,
    }));
  }
}
