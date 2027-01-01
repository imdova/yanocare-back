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
  sendCodeSchema,
  verifyCodeSchema,
  type SendCode,
  type VerifyCode,
} from './auth.schemas.js';
import { CurrentUser } from './current-user.decorator.js';
import { sessionCookie } from './session-cookie.js';
import { SessionGuard } from './session.guard.js';
import { SessionsService } from './sessions.service.js';
import type { UserDocument, UserRole } from './user.schema.js';

export interface AccountResponse {
  /** Patients have a mobile, and work accounts have an email. */
  mobile: string | null;
  email: string | null;
  /** Work accounts only, once it was written. */
  name: string | null;
  roles: UserRole[];
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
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
  me(@CurrentUser() user: UserDocument): AccountResponse {
    return {
      mobile: user.mobile ?? null,
      email: user.email ?? null,
      name: user.name ?? null,
      roles: user.roles,
    };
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
