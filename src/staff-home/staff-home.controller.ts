import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { StaffRole } from '../auth/staff-accounts.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { StaffTasksService, type StaffTask } from './staff-tasks.service.js';
import {
  StaffHomeService,
  type StaffHomeResponse,
} from './staff-home.service.js';

@Controller('staff/home')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'finance', 'catalogue', 'admin')
export class StaffHomeController {
  constructor(
    private readonly home: StaffHomeService,
    private readonly tasks: StaffTasksService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'What waits for this person, today and the last week',
  })
  get(@CurrentUser() user: UserDocument): Promise<StaffHomeResponse> {
    return this.home.get(user.roles[0] as StaffRole);
  }

  @Get('tasks')
  @ApiOperation({ summary: 'Only the counts, for the menu' })
  listTasks(@CurrentUser() user: UserDocument): Promise<StaffTask[]> {
    return this.tasks.list(user.roles[0] as StaffRole);
  }
}
