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
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { CommissionsService } from './commissions.service.js';
import {
  disputeListSchema,
  monthSchema,
  resolveDisputeSchema,
  setRateSchema,
  type DisputeList,
  type ResolveDispute,
  type SetRate,
} from './finance.schemas.js';
import {
  StatementsService,
  type DisputeResponse,
  type Statement,
} from './statements.service.js';

/** Commission, monthly statements and disputes. Never shows a prescription. */
@Controller('finance')
@UseGuards(SessionGuard, RolesGuard)
@Roles('finance', 'admin')
export class FinanceController {
  constructor(
    private readonly statements: StatementsService,
    private readonly commissions: CommissionsService,
    private readonly audit: AuditService,
  ) {}

  @Get('statements')
  @ApiOperation({ summary: 'What each place owes for one month' })
  list(
    @Query('month', { schema: monthSchema }) month: string,
  ): Promise<Statement[]> {
    return this.statements.forMonth(month);
  }

  @Put('contracts/:providerId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The commission of a place, from now on' })
  async setRate(
    @CurrentUser() user: UserDocument,
    @Param('providerId', { schema: objectIdSchema }) providerId: string,
    @Body({ schema: setRateSchema }) { rate }: SetRate,
  ): Promise<void> {
    await this.commissions.setRate(
      new Types.ObjectId(providerId),
      rate,
      user._id,
    );
    await this.audit.record(user._id, 'contract_changed', providerId);
  }

  @Get('disputes')
  @ApiOperation({ summary: 'Visits the patient and the place disagree about' })
  disputes(
    @Query('list', { schema: disputeListSchema }) list: DisputeList,
  ): Promise<DisputeResponse[]> {
    return this.statements.disputes(list === 'open');
  }

  @Post('disputes/:id/resolve')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close a dispute with what was really paid' })
  resolve(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: resolveDisputeSchema }) body: ResolveDispute,
  ): Promise<void> {
    return this.commissions.resolve(id, body, user._id);
  }
}
