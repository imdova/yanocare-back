import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import {
  passwordSchema,
  sendCodeSchema,
  verifyCodeSchema,
  type Password,
  type SendCode,
  type VerifyCode,
} from './auth.schemas.js';
import { CurrentSession, CurrentUser } from './current-user.decorator.js';
import { sessionCookie } from './session-cookie.js';
import { SessionGuard } from './session.guard.js';
import type { SessionDocument } from './session.schema.js';
import { SessionsService } from './sessions.service.js';
import { StaffPasswordService } from './staff-password.service.js';
import type { UserDocument } from './user.schema.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly passwords: StaffPasswordService,
  ) {}

  @Post('code')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Text a one-time code to a mobile number' })
  sendCode(@Body({ schema: sendCodeSchema }) body: SendCode): Promise<void> {
    return this.auth.sendCode(body.mobile);
  }

  @Post('verify')
  @HttpCode(204)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sign in with the code. Sets the session cookie' })
  async verify(
    @Body({ schema: verifyCodeSchema }) body: VerifyCode,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    sessionCookie.write(
      response,
      await this.auth.verifyCode(body.mobile, body.code),
    );
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @ApiOperation({ summary: 'The signed-in account' })
  async me(
    @CurrentUser() user: UserDocument,
    @CurrentSession() session: SessionDocument,
  ) {
    return {
      mobile: user.mobile,
      roles: user.roles,
      staffAccess: await this.passwords.accessOf(user, session),
    };
  }

  @Post('staff/password')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Staff choose their password the first time' })
  createPassword(
    @CurrentUser() user: UserDocument,
    @CurrentSession() session: SessionDocument,
    @Body({ schema: passwordSchema }) { password }: Password,
  ): Promise<void> {
    return this.passwords.create(user, session, password);
  }

  @Post('staff/open')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Staff give their password, after the mobile code' })
  openStaffScreens(
    @CurrentUser() user: UserDocument,
    @CurrentSession() session: SessionDocument,
    @Body({ schema: passwordSchema }) { password }: Password,
  ): Promise<void> {
    return this.passwords.check(user, session, password);
  }

  @Post('sign-out')
  @HttpCode(204)
  async signOut(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = sessionCookie.read(request);
    if (token) await this.sessions.end(token);
    sessionCookie.clear(response);
  }
}
