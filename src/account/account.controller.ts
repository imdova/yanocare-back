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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { sessionCookie } from '../auth/session-cookie.js';
import { SessionsService } from '../auth/sessions.service.js';
import { PatientGuard } from '../auth/patient.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { patientNameSchema } from '../shared/patient.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { AccountService, type AccountSummary } from './account.service.js';
import { PeopleService, type PersonResponse } from './people.service.js';
import { SentService, type ConsentResponse } from './sent.service.js';

const personSchema = z.strictObject({ name: patientNameSchema });
type PersonInput = z.infer<typeof personSchema>;

@Controller('account')
@UseGuards(PatientGuard)
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly people: PeopleService,
    private readonly sent: SentService,
    private readonly sessions: SessionsService,
  ) {}

  @Get('people')
  @ApiOperation({ summary: 'The people I sent requests for' })
  list(@CurrentUser() user: UserDocument): Promise<PersonResponse[]> {
    return this.people.list(user._id);
  }

  @Post('people')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Add someone of my family' })
  addPerson(
    @CurrentUser() user: UserDocument,
    @Body({ schema: personSchema }) { name }: PersonInput,
  ): Promise<void> {
    return this.people.addFamily(user._id, name);
  }

  @Put('people/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Correct a name that no open request uses' })
  renamePerson(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: personSchema }) { name }: PersonInput,
  ): Promise<void> {
    return this.people.rename(user._id, id, name);
  }

  @Post('people/:id/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Take someone off my list' })
  removePerson(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<void> {
    return this.people.remove(user._id, id);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Who each request is for, and my next visits' })
  summary(@CurrentUser() user: UserDocument): Promise<AccountSummary> {
    return this.account.summary(user._id);
  }

  @Get('consents')
  @ApiOperation({ summary: 'What I agreed to, and what I took back' })
  consents(@CurrentUser() user: UserDocument): Promise<ConsentResponse[]> {
    return this.sent.consents(user._id);
  }

  @Post('consents/:id/withdraw')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop using my health data for one thing I sent' })
  withdrawOne(
    @CurrentUser() user: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<void> {
    return this.sent.withdraw(user._id, id);
  }

  @Post('sign-out-everywhere')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Sign out on every device, this one too' })
  async signOut(
    @CurrentUser() user: UserDocument,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.sessions.endAll(user._id);
    sessionCookie.clear(response);
  }

  @Get('data')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('Content-Disposition', 'attachment; filename="yano-care-data.json"')
  @ApiOperation({ summary: 'Everything held about me' })
  data(@CurrentUser() user: UserDocument): Promise<object> {
    return this.account.export(user);
  }

  @Post('requests/:reference/withdraw-consent')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop using my health data for this request' })
  withdraw(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<void> {
    return this.account.withdrawConsent(user, reference);
  }

  @Post('delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete my account. Cannot be undone' })
  async erase(
    @CurrentUser() user: UserDocument,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.account.erase(user);
    sessionCookie.clear(response);
  }
}
