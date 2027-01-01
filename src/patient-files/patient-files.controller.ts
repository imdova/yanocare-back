import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  searchTextSchema,
  type SearchText,
} from '../staff-home/staff-search.schemas.js';
import { PatientFinder, type FoundPatient } from './patient-finder.service.js';
import { openFileSchema, type OpenFile } from './patient-files.schemas.js';
import {
  PatientFilesService,
  type PatientFile,
  type RecentFile,
} from './patient-files.service.js';

@Controller('ops/patients')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class PatientFilesController {
  constructor(
    private readonly finder: PatientFinder,
    private readonly files: PatientFilesService,
  ) {}

  /** A POST, so a mobile never reaches an address or a log. */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Find one patient by mobile or by a number' })
  search(
    @CurrentUser() { _id }: UserDocument,
    @Body({ schema: searchTextSchema }) text: SearchText,
  ): Promise<FoundPatient[]> {
    return this.finder.search(_id, text);
  }

  @Get('recent')
  @ApiOperation({ summary: 'The last files this person opened' })
  recent(@CurrentUser() { _id }: UserDocument): Promise<RecentFile[]> {
    return this.files.recent(_id);
  }

  @Post(':id/open')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Say why, and open the file for 30 minutes' })
  open(
    @CurrentUser() { _id }: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: openFileSchema }) why: OpenFile,
  ): Promise<void> {
    return this.files.open(_id, new Types.ObjectId(id), why);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Everything one patient sent' })
  get(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<PatientFile> {
    return this.files.get(user, new Types.ObjectId(id));
  }
}
