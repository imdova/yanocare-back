import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  StreamableFile,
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
  addEntrySchema,
  disputeListSchema,
  monthSchema,
  resolveDisputeSchema,
  setRateSchema,
  voidEntrySchema,
  type AddEntry,
  type DisputeList,
  type ResolveDispute,
  type SetRate,
  type VoidEntry,
} from './finance.schemas.js';
import { DisputesService, type DisputeResponse } from './disputes.service.js';
import { writeAccountSheet } from './account-sheet.js';
import {
  AccountsService,
  type AccountFile,
  type AccountRow,
} from './accounts.service.js';
import { sheetType } from '../shared/excel.js';

const ProviderId = () => Param('providerId', { schema: objectIdSchema });

/** Commission, accounts of places, and disputes. Never shows a prescription. */
@Controller('finance')
@UseGuards(SessionGuard, RolesGuard)
@Roles('finance', 'admin')
export class FinanceController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly disputes: DisputesService,
    private readonly commissions: CommissionsService,
    private readonly audit: AuditService,
  ) {}

  @Get('accounts')
  @ApiOperation({ summary: 'What each place owes for one month' })
  list(
    @Query('month', { schema: monthSchema }) month: string,
  ): Promise<AccountRow[]> {
    return this.accounts.list(month);
  }

  @Get('accounts/:providerId')
  @ApiOperation({ summary: 'One place: its visits, payments and rates' })
  get(
    @ProviderId() providerId: string,
    @Query('month', { schema: monthSchema }) month: string,
  ): Promise<AccountFile> {
    return this.accounts.get(providerId, month);
  }

  @Get('accounts/:providerId/file')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The same account as an Excel file' })
  async file(
    @ProviderId() providerId: string,
    @Query('month', { schema: monthSchema }) month: string,
  ): Promise<StreamableFile> {
    const account = await this.accounts.get(providerId, month);
    return new StreamableFile(await writeAccountSheet(account), {
      type: sheetType,
      disposition: `attachment; filename="yano-care-account-${month}.xlsx"`,
    });
  }

  @Post('accounts/:providerId/entries')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'A payment from the place, or an adjustment' })
  addEntry(
    @CurrentUser() { _id }: UserDocument,
    @ProviderId() providerId: string,
    @Body({ schema: addEntrySchema }) input: AddEntry,
  ): Promise<void> {
    return this.accounts.addEntry(_id, providerId, input);
  }

  @Post('entries/:id/void')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'It was wrong. It stays, and counts no more' })
  voidEntry(
    @CurrentUser() { _id }: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: voidEntrySchema }) { reason }: VoidEntry,
  ): Promise<void> {
    return this.accounts.voidEntry(_id, id, reason);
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
  listDisputes(
    @Query('list', { schema: disputeListSchema }) list: DisputeList,
  ): Promise<DisputeResponse[]> {
    return this.disputes.list(list === 'open');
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
