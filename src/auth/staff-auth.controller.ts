import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  acceptInviteSchema,
  inviteSchema,
  staffSignInSchema,
  type AcceptInvite,
  type Invite,
  type StaffSignIn,
} from './auth.schemas.js';
import { sessionCookie } from './session-cookie.js';
import { StaffAccountsService } from './staff-accounts.service.js';
import { StaffSignInService } from './staff-sign-in.service.js';

export interface InviteResponse {
  email: string;
  /** The end of the number that gets a code, or null when none is needed. */
  codeGoesTo: string | null;
}

/** The team, labs, clinics and pharmacies. Patients use `/auth/code`. */
@Controller('auth/staff')
@Throttle({ default: { limit: 10, ttl: 60_000 } })
export class StaffAuthController {
  constructor(
    private readonly signIns: StaffSignInService,
    private readonly accounts: StaffAccountsService,
  ) {}

  @Post('sign-in')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign in to work with an email and a password' })
  async signIn(
    @Body({ schema: staffSignInSchema }) { email, password }: StaffSignIn,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    sessionCookie.write(response, await this.signIns.signIn(email, password));
  }

  @Post('invite')
  @HttpCode(200)
  @ApiOperation({ summary: 'Whose link this is, before they set a password' })
  async invite(
    @Body({ schema: inviteSchema }) { token }: Invite,
  ): Promise<InviteResponse> {
    const user = await this.accounts.invited(token);
    const needsCode = this.accounts.mustConfirmMobile(user);
    return {
      email: user.email!,
      codeGoesTo: needsCode ? user.workMobile!.slice(-3) : null,
    };
  }

  @Post('invite/code')
  @HttpCode(204)
  @ApiOperation({ summary: 'Text a code to confirm the number of a place' })
  sendCode(@Body({ schema: inviteSchema }) { token }: Invite): Promise<void> {
    return this.accounts.sendCode(token);
  }

  @Post('invite/accept')
  @HttpCode(204)
  @ApiOperation({ summary: 'Set the password and sign in' })
  async accept(
    @Body({ schema: acceptInviteSchema })
    { token, password, code }: AcceptInvite,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    sessionCookie.write(
      response,
      await this.accounts.accept(token, password, code),
    );
  }
}
