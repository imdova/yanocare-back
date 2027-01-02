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
import { z } from 'zod';
import type { AuditAction } from '../audit/audit-log.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { personNameSchema } from '../auth/auth.schemas.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { StaffAccountsService } from '../auth/staff-accounts.service.js';
import {
  StaffMailer,
  type InviteLinkResponse,
} from '../auth/staff-mailer.service.js';
import { teamRoles } from '../auth/staff-roles.js';
import { roleOf, TeamAccountsService } from '../auth/team-accounts.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { emailSchema } from '../shared/email.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { TeamService, type TeamMember } from './team.service.js';

const changeSchema = z.strictObject({
  name: personNameSchema,
  role: z.enum(teamRoles),
});
const addSchema = changeSchema.extend({ email: emailSchema });

/** Who works at Yano Care itself, and what each may open. */
@Controller('admin/team')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class TeamController {
  constructor(
    private readonly team: TeamService,
    private readonly people: TeamAccountsService,
    private readonly accounts: StaffAccountsService,
    private readonly mailer: StaffMailer,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Everyone in the team, closed accounts too' })
  list(@CurrentUser() admin: UserDocument): Promise<TeamMember[]> {
    return this.team.list(admin);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add someone, and email their private link' })
  async add(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: addSchema }) body: z.infer<typeof addSchema>,
  ): Promise<InviteLinkResponse> {
    const token = await this.people.add(body);
    await this.log(admin, 'staff_added', `${body.email} ${body.role}`);
    return this.mailer.deliver(body.email, token);
  }

  @Put(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change a name or a role' })
  async change(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: changeSchema }) body: z.infer<typeof changeSchema>,
  ): Promise<void> {
    const person = await this.colleague(admin, id);
    await this.people.change(person, body);
    if (roleOf(person) !== body.role) {
      await this.log(admin, 'role_changed', `${person.email} ${body.role}`);
    }
    if (person.name !== body.name) {
      await this.log(admin, 'staff_renamed', person.email!);
    }
  }

  @Post(':id/link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'A new link for a password. The old one stops' })
  async sendLink(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<InviteLinkResponse> {
    const { email } = await this.colleague(admin, id);
    const token = await this.accounts.invite(email!);
    await this.log(admin, 'password_reset', email!);
    return this.mailer.deliver(email!, token, 'reset');
  }

  @Post(':id/sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign someone out on every device' })
  async signOut(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<void> {
    const person = await this.colleague(admin, id);
    await this.people.signOut(person);
    await this.log(admin, 'staff_signed_out', person.email!);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close an account. Its history stays' })
  async close(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<void> {
    const { email } = await this.colleague(admin, id);
    await this.accounts.remove(email!);
    await this.log(admin, 'staff_closed', email!);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Open a closed account again, with a new link' })
  async reopen(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<InviteLinkResponse> {
    const person = await this.people.require(id, false);
    const token = await this.people.reopen(person);
    await this.log(
      admin,
      'staff_reopened',
      `${person.email} ${roleOf(person)}`,
    );
    return this.mailer.deliver(person.email!, token);
  }

  /** Nobody can lock themselves, and so everybody, out. */
  private async colleague(
    admin: UserDocument,
    id: string,
  ): Promise<UserDocument> {
    if (admin._id.equals(id)) throw new ApiException('own_access');
    return this.people.require(id);
  }

  private log(admin: UserDocument, action: AuditAction, entity: string) {
    return this.audit.record(admin._id, action, entity);
  }
}
