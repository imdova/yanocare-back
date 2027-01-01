import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  createEnquirySchema,
  enquiryListSchema,
  type CreateEnquiry,
  type EnquiryList,
} from './enquiries.schemas.js';
import { EnquiriesService, type EnquiryResponse } from './enquiries.service.js';

@Controller('enquiries')
export class EnquiriesController {
  constructor(private readonly enquiries: EnquiriesService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Write to the team, or ask to join as a place' })
  add(
    @Body({ schema: createEnquirySchema }) body: CreateEnquiry,
  ): Promise<void> {
    return this.enquiries.add(body);
  }
}

@Controller('ops/enquiries')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class StaffEnquiriesController {
  constructor(private readonly enquiries: EnquiriesService) {}

  @Get()
  @ApiOperation({ summary: 'Messages waiting for an answer, or answered' })
  list(
    @Query('list', { schema: enquiryListSchema }) list: EnquiryList,
  ): Promise<EnquiryResponse[]> {
    return this.enquiries.list(list);
  }

  @Post(':id/answered')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Someone called this person back' })
  answered(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<void> {
    return this.enquiries.markAnswered(id, user._id);
  }
}
