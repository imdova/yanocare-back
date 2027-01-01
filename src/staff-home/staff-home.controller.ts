import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { StaffRole } from '../auth/staff-accounts.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import {
  StaffHomeService,
  type StaffHomeResponse,
} from './staff-home.service.js';

@Controller('staff/home')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'finance', 'catalogue', 'admin')
export class StaffHomeController {
  constructor(private readonly home: StaffHomeService) {}

  @Get()
  @ApiOperation({ summary: 'What waits for this person, and today in numbers' })
  get(@CurrentUser() user: UserDocument): Promise<StaffHomeResponse> {
    return this.home.get(user.roles[0] as StaffRole);
  }
}
