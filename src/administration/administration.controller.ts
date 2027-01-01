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
import { StaffPasswordService } from '../auth/staff-password.service.js';
import { UsersService } from '../auth/users.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import {
  toBranchResponse,
  type BranchResponse,
} from '../providers/branch.response.js';
import { ProvidersService } from '../providers/providers.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  addBranchSchema,
  setStaffSchema,
  staffMobileSchema,
  verifyBranchSchema,
  type AddBranch,
  type SetStaff,
  type StaffMobile,
  type VerifyBranch,
} from './administration.schemas.js';

export interface StaffResponse {
  mobile: string;
  role: string;
  branchIds: string[];
}

/** Labs, scan centres, and who may work on the platform. */
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class AdministrationController {
  constructor(
    private readonly providers: ProvidersService,
    private readonly areas: AreasService,
    private readonly users: UsersService,
    private readonly passwords: StaffPasswordService,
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
    return (await this.users.listStaff()).map((user) => ({
      mobile: user.mobile,
      role: user.roles[0],
      branchIds: user.branchIds.map(String),
    }));
  }

  @Put('staff')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Give a number a role, or take it back' })
  async setStaff(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: setStaffSchema }) { mobile, role, branchIds }: SetStaff,
  ): Promise<void> {
    // Nobody can lock themselves, and so everybody, out.
    if (mobile === admin.mobile) throw new ApiException('own_access');
    const branches = await this.providers.listBranches({
      _id: { $in: branchIds },
    });
    if (branches.length !== branchIds.length) {
      throw new ApiException('branch_not_found');
    }
    await this.users.setRole(
      mobile,
      role,
      branchIds.map((id) => new Types.ObjectId(id)),
    );
    // A new role starts with a new password and a new sign-in.
    await this.passwords.reset(mobile);
    await this.audit.record(admin._id, 'staff_changed', mobile);
  }

  @Post('staff/reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Let someone choose a new password' })
  async resetPassword(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: staffMobileSchema }) { mobile }: StaffMobile,
  ): Promise<void> {
    if (mobile === admin.mobile) throw new ApiException('own_access');
    await this.passwords.reset(mobile);
    await this.audit.record(admin._id, 'password_reset', mobile);
  }
}
