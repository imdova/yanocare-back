import {
  Body,
  Controller,
  HttpCode,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  acceptInviteSchema,
  forgotPasswordSchema,
  inviteSchema,
  staffNameSchema,
  staffSignInSchema,
  type AcceptInvite,
  type ForgotPassword,
  type Invite,
  type StaffName,
  type StaffSignIn,
} from './auth.schemas.js';
import { CurrentUser } from './current-user.decorator.js';
import { RolesGuard, Roles } from './roles.guard.js';
import { SessionGuard } from './session.guard.js';
import type { UserDocument } from './user.schema.js';
import { UsersService } from './users.service.js';
import { deviceCookie, sessionCookie } from './session-cookie.js';
import { StaffAccountsService } from './staff-accounts.service.js';
import {
  StaffSignInService,
  type WorkSession,
} from './staff-sign-in.service.js';

export interface SignInResponse {
  /** True when this device is new and a code was emailed. */
  codeSent: boolean;
}

export interface InviteResponse {
  email: string;
  /** The page that opens after the password is set. */
  screen: string;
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
    private readonly users: UsersService,
  ) {}

  @Post('sign-in')
  @HttpCode(200)
  @ApiOperation({ summary: 'Email and password, and a code on a new device' })
  async signIn(
    @Body({ schema: staffSignInSchema }) input: StaffSignIn,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SignInResponse> {
    const device = deviceCookie.read(request);
    const opened = await this.signIns.signIn(input, device);
    if (opened) this.open(response, opened);
    return { codeSent: opened === null };
  }

  @Post('forgot')
  @HttpCode(204)
  @ApiOperation({ summary: 'Email a link for a new password' })
  forgot(
    @Body({ schema: forgotPasswordSchema }) { email }: ForgotPassword,
  ): Promise<void> {
    return this.accounts.forgotten(email);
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
      screen: user.workScreen ?? '/staff',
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
    this.open(response, await this.accounts.accept(token, password, code));
  }

  @Put('name')
  @HttpCode(204)
  @UseGuards(SessionGuard, RolesGuard)
  @Roles('operations', 'finance', 'catalogue', 'provider', 'admin')
  @ApiOperation({ summary: 'How colleagues see me' })
  rename(
    @CurrentUser() user: UserDocument,
    @Body({ schema: staffNameSchema }) { name }: StaffName,
  ): Promise<void> {
    return this.users.rename(user._id, name);
  }

  private open(response: Response, { session, device }: WorkSession): void {
    sessionCookie.write(response, session);
    if (device) deviceCookie.write(response, device);
  }
}
