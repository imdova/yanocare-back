import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { sheetType } from '../shared/excel.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  InterestFollowUpService,
  type Demand,
  type InterestList,
} from './interest-follow-up.service.js';
import {
  areaFilterSchema,
  calledSchema,
  followUpSchema,
  searchInterestsSchema,
  serviceFilterSchema,
  statusFilterSchema,
  type CalledInput,
  type FollowUpInput,
  type InterestFilters,
  type SearchInterests,
} from './service-interests.schemas.js';

@Controller('ops/service-interests')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class StaffInterestsController {
  constructor(private readonly followUps: InterestFollowUpService) {}

  @Get('demand')
  @ApiOperation({ summary: 'How many people wait, by service and area' })
  demand(): Promise<Demand> {
    return this.followUps.demand();
  }

  @Post('search')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'The people who left a number, the latest first' })
  search(
    @Body({ schema: searchInterestsSchema }) body: SearchInterests,
  ): Promise<InterestList> {
    return this.followUps.search(body);
  }

  @Get('file')
  @ApiOperation({ summary: 'The same list as an Excel file. It is logged' })
  async file(
    @CurrentUser() user: UserDocument,
    @Query('service', { schema: serviceFilterSchema })
    service: InterestFilters['service'],
    @Query('area', { schema: areaFilterSchema }) area: InterestFilters['area'],
    @Query('status', { schema: statusFilterSchema })
    status: InterestFilters['status'],
  ): Promise<StreamableFile> {
    const content = await this.followUps.export(user._id, {
      service,
      area,
      status,
    });
    return new StreamableFile(content, {
      type: sheetType,
      disposition: 'attachment; filename="yano-care-interests.xlsx"',
    });
  }

  @Post('called')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'These people were called' })
  called(
    @CurrentUser() user: UserDocument,
    @Body({ schema: calledSchema }) { ids }: CalledInput,
  ): Promise<void> {
    return this.followUps.markCalled(user._id, ids);
  }

  @Post(':id/follow-ups')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'A new status, a note, or both' })
  followUp(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: followUpSchema }) body: FollowUpInput,
  ): Promise<void> {
    return this.followUps.followUp(user._id, id, body);
  }
}
