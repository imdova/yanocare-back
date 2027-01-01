import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { sessionCookie } from '../auth/session-cookie.js';
import { PatientGuard } from '../auth/patient.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { AccountService, type PersonResponse } from './account.service.js';

@Controller('account')
@UseGuards(PatientGuard)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('people')
  @ApiOperation({ summary: 'The people I sent requests for' })
  people(@CurrentUser() user: UserDocument): Promise<PersonResponse[]> {
    return this.account.people(user);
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
