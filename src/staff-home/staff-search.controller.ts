import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { searchTextSchema, type SearchText } from './staff-search.schemas.js';
import {
  StaffSearchService,
  type SearchResult,
} from './staff-search.service.js';

@Controller('staff/search')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class StaffSearchController {
  constructor(private readonly search: StaffSearchService) {}

  /** A POST, so a mobile never reaches an address or a log. */
  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Find work by its number or the patient’s mobile' })
  find(
    @CurrentUser() user: UserDocument,
    @Body({ schema: searchTextSchema }) text: SearchText,
  ): Promise<SearchResult[]> {
    return this.search.find(user._id, text);
  }
}
