import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  staffEmailSchema,
  type StaffEmail,
} from '../administration/administration.schemas.js';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PlacePeopleService } from '../auth/place-people.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { StaffAccountsService } from '../auth/staff-accounts.service.js';
import { StaffMailer } from '../auth/staff-mailer.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { screenOf } from '../providers/place-screens.js';
import { OwnPlaceService } from './own-place.service.js';
import { addPersonSchema, type AddPerson } from './place-management.schemas.js';

export interface PlacePerson {
  name: string | null;
  email: string;
  mobile: string | null;
  branchIds: string[];
  /** Has not set a password yet. */
  waiting: boolean;
  manages: boolean;
}

export interface SentLink {
  /**
   * The link itself is never given here. With it, a manager could sign in as
   * someone else, and the record of who did what would be wrong.
   */
  emailed: boolean;
}

/** A manager opens and closes the accounts of reception. */
@Controller('place/people')
@UseGuards(SessionGuard, RolesGuard)
@Roles('place_manager')
export class PlacePeopleController {
  constructor(
    private readonly people: PlacePeopleService,
    private readonly place: OwnPlaceService,
    private readonly accounts: StaffAccountsService,
    private readonly mailer: StaffMailer,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@CurrentUser() manager: UserDocument): Promise<PlacePerson[]> {
    return (await this.people.list(manager)).map((person) => ({
      name: person.name ?? null,
      email: person.email!,
      mobile: person.workMobile ?? null,
      // Branches of theirs that this manager does not have stay out.
      branchIds: person.branchIds
        .filter((id) => manager.branchIds.some((own) => own.equals(id)))
        .map(String),
      waiting: !person.passwordHash,
      manages: person.roles.includes('place_manager'),
    }));
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Someone for reception. Gets a link by email' })
  async add(
    @CurrentUser() manager: UserDocument,
    @Body({ schema: addPersonSchema }) { branchId, ...person }: AddPerson,
  ): Promise<SentLink> {
    const { branch, provider } = await this.place.require(manager, branchId);
    const token = await this.people.add({
      ...person,
      branchId: branch._id,
      workScreen: screenOf(provider.type, 'provider'),
    });
    await this.audit.record(manager._id, 'staff_changed', person.email);
    return { emailed: await this.mailer.sendLink(person.email, token) };
  }

  @Post('link')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'A new link to choose a password' })
  async sendLink(
    @CurrentUser() manager: UserDocument,
    @Body({ schema: staffEmailSchema }) { email }: StaffEmail,
  ): Promise<SentLink> {
    const person = await this.people.require(manager, email);
    const kind = person.passwordHash ? 'reset' : 'new';
    const token = await this.accounts.invite(email);
    await this.audit.record(manager._id, 'password_reset', email);
    return { emailed: await this.mailer.sendLink(email, token, kind) };
  }

  @Post('remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Close the account of someone at reception' })
  async remove(
    @CurrentUser() manager: UserDocument,
    @Body({ schema: staffEmailSchema }) { email }: StaffEmail,
  ): Promise<void> {
    await this.people.require(manager, email);
    await this.accounts.remove(email);
    await this.audit.record(manager._id, 'staff_changed', email);
  }
}
