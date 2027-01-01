import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { StaffAccountsService } from '../auth/staff-accounts.service.js';
import { StaffMailer } from '../auth/staff-mailer.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import {
  toBranchResponse,
  type BranchResponse,
} from '../providers/branch.response.js';
import type { ProviderType } from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  addBranchSchema,
  setStaffSchema,
  staffEmailSchema,
  verifyBranchSchema,
  type AddBranch,
  type SetStaff,
  type StaffEmail,
  type VerifyBranch,
} from './administration.schemas.js';

/** Where each kind of place answers its requests. */
const placeScreens: Record<ProviderType, string> = {
  lab: '/lab',
  scan_centre: '/lab',
  clinic: '/clinic',
  pharmacy: '/pharmacy',
};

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

export interface InviteLinkResponse {
  /** Private, and given once. For sending by hand when the email fails. */
  link: string;
  emailed: boolean;
}

/** Labs, scan centres, and who may work on the platform. */
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class AdministrationController {
  constructor(
    private readonly providers: ProvidersService,
    private readonly areas: AreasService,
    private readonly accounts: StaffAccountsService,
    private readonly mailer: StaffMailer,
    private readonly audit: AuditService,
  ) {}

  @Get('branches')
  async branches(): Promise<BranchResponse[]> {
    return (await this.providers.listBranches({})).map(toBranchResponse);
  }

  @Post('branches')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Add a branch, with its lab or centre if new' })
  async addBranch(
    @Body({ schema: addBranchSchema })
    { providerId, provider, branch }: AddBranch,
  ): Promise<void> {
    const area = await this.areas.requireBySlug(branch.area);
    const details = {
      areaId: area._id,
      nameAr: branch.name.ar,
      nameEn: branch.name.en,
      addressAr: branch.address.ar,
      addressEn: branch.address.en,
      phone: branch.phone,
      latitude: branch.latitude,
      longitude: branch.longitude,
    };
    if (providerId) return this.providers.addBranch(providerId, details);
    const { type, name, licenceNumber } = provider!;
    return this.providers.add(
      { type, licenceNumber, nameAr: name.ar, nameEn: name.en },
      details,
    );
  }

  @Put('branches/:id/verified')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Open or close a branch after a licence check' })
  async verify(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: verifyBranchSchema }) { verified }: VerifyBranch,
  ): Promise<void> {
    await this.providers.setVerified(id, verified);
    await this.audit.record(admin._id, 'branch_changed', id);
  }

  @Get('staff')
  async staff(): Promise<StaffResponse[]> {
    return (await this.accounts.list()).map((user) => ({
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
  @ApiOperation({ summary: 'Add a work account or change its role' })
  async setStaff(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: setStaffSchema }) { branchIds, ...details }: SetStaff,
  ): Promise<InviteLinkResponse> {
    this.refuseOwn(admin, details.email);
    const branches = await this.providers.listBranches({
      _id: { $in: branchIds },
    });
    if (branches.length !== branchIds.length) {
      throw new ApiException('branch_not_found');
    }
    const token = await this.accounts.save({
      ...details,
      workScreen: branches[0]
        ? placeScreens[toBranchResponse(branches[0]).type]
        : '/staff',
      branchIds: branchIds.map((id) => new Types.ObjectId(id)),
    });
    await this.audit.record(admin._id, 'staff_changed', details.email);
    return this.deliver(details.email, token);
  }

  @Post('staff/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close a work account' })
  async removeStaff(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: staffEmailSchema }) { email }: StaffEmail,
  ): Promise<void> {
    this.refuseOwn(admin, email);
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
    this.refuseOwn(admin, email);
    const token = await this.accounts.invite(email);
    await this.audit.record(admin._id, 'password_reset', email);
    return this.deliver(email, token, 'reset');
  }

  private async deliver(
    email: string,
    token: string,
    kind: 'new' | 'reset' = 'new',
  ): Promise<InviteLinkResponse> {
    return {
      link: this.mailer.linkOf(token),
      emailed: await this.mailer.sendLink(email, token, kind),
    };
  }

  /** Nobody can lock themselves, and so everybody, out. */
  private refuseOwn(admin: UserDocument, email: string): void {
    if (email === admin.email) throw new ApiException('own_access');
  }
}
