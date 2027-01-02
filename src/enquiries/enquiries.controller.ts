import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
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
  enquiryTurnSchema,
  recordCallSchema,
  setTopicSchema,
  type CreateEnquiry,
  type EnquiryTurn,
  type RecordCall,
  type SetTopic,
} from './enquiries.schemas.js';
import { EnquiriesService } from './enquiries.service.js';
import { EnquiryDeskService } from './enquiry-desk.service.js';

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

const Id = () => Param('id', { schema: objectIdSchema });

@Controller('ops/enquiries')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class StaffEnquiriesController {
  constructor(private readonly desk: EnquiryDeskService) {}

  @Get()
  @ApiOperation({ summary: 'Messages by what happens next' })
  list(
    @Query('turn', { schema: enquiryTurnSchema }) turn: EnquiryTurn,
  ): ReturnType<EnquiryDeskService['list']> {
    return this.desk.list(turn);
  }

  @Put(':id/topic')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'What the message is about' })
  setTopic(
    @Id() id: string,
    @Body({ schema: setTopicSchema }) { topic }: SetTopic,
  ): Promise<void> {
    return this.desk.setTopic(id, topic);
  }

  @Post(':id/calls')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'What came out of a call' })
  recordCall(
    @CurrentUser() { _id }: UserDocument,
    @Id() id: string,
    @Body({ schema: recordCallSchema }) input: RecordCall,
  ): Promise<void> {
    return this.desk.recordCall(_id, id, input);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'It was not finished after all' })
  reopen(
    @CurrentUser() { _id }: UserDocument,
    @Id() id: string,
  ): Promise<void> {
    return this.desk.reopen(_id, id);
  }
}
