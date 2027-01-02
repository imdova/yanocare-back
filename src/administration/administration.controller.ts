import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { StaffAccountsService } from '../auth/staff-accounts.service.js';
import {
  StaffMailer,
  type InviteLinkResponse,
} from '../auth/staff-mailer.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import {
  toBranchResponse,
  type BranchResponse,
} from '../providers/branch.response.js';
import { screenOf } from '../providers/place-screens.js';
import { ProvidersService } from '../providers/providers.service.js';
import {
  setStaffSchema,
  staffEmailSchema,
  type SetStaff,
  type StaffEmail,
} from './administration.schemas.js';

export interface StaffResponse {
  name: string | null;
  email: string;
  role: string;
  mobile: string | null;
  mobileConfirmed: boolean;
  /** Has not set a password yet. */
  waiting: boolean;
  branchIds: string[];
}

/** Labs, scan centres, clinics and pharmacies, and who works there. */
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class AdministrationController {
  constructor(
    private readonly providers: ProvidersService,
    private readonly accounts: StaffAccountsService,
    private readonly mailer: StaffMailer,
    private readonly audit: AuditService,
  ) {}

  @Get('branches')
  async branches(): Promise<BranchResponse[]> {
    return (await this.providers.listBranches({})).map(toBranchResponse);
  }

  @Get('staff')
  async staff(): Promise<StaffResponse[]> {
    return (await this.accounts.listAtPlaces()).map((user) => ({
      email: user.email!,
      name: user.name ?? null,
      role: user.roles[0],
      mobile: user.workMobile ?? null,
      mobileConfirmed: Boolean(user.workMobileConfirmedAt),
      waiting: !user.passwordHash,
      branchIds: user.branchIds.map(String),
    }));
  }

  @Put('staff')
  @ApiOperation({ summary: 'Add someone at a place, or change their role' })
  async setStaff(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: setStaffSchema }) { branchIds, ...details }: SetStaff,
  ): Promise<InviteLinkResponse> {
    await this.accounts.refuseTeam(details.email);
    const branches = await this.providers.listBranches({
      _id: { $in: branchIds },
    });
    // A manager has one place. The screens speak about it by its name.
    const places = new Set(branches.map(({ provider }) => provider.id));
    if (
      branches.length !== branchIds.length ||
      (details.role === 'place_manager' && places.size > 1)
    ) {
      throw new ApiException('branch_not_found');
    }
    const token = await this.accounts.save({
      ...details,
      workScreen: screenOf(branches[0].provider.type, details.role),
      branchIds: branchIds.map((id) => new Types.ObjectId(id)),
    });
    await this.audit.record(admin._id, 'staff_changed', details.email);
    return this.mailer.deliver(details.email, token);
  }

  @Post('staff/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close a work account' })
  async removeStaff(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: staffEmailSchema }) { email }: StaffEmail,
  ): Promise<void> {
    await this.accounts.refuseTeam(email);
    await this.accounts.remove(email);
    await this.audit.record(admin._id, 'staff_changed', email);
  }

  @Post('staff/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'A new link for someone to choose a password' })
  async resetPassword(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: staffEmailSchema }) { email }: StaffEmail,
  ): Promise<InviteLinkResponse> {
    await this.accounts.refuseTeam(email);
    const token = await this.accounts.invite(email);
    await this.audit.record(admin._id, 'password_reset', email);
    return this.mailer.deliver(email, token, 'reset');
  }
}
