import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { SessionsService } from './sessions.service.js';
import { SignInCodeService } from './sign-in-code.service.js';
import { User } from './user.schema.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly codes: SignInCodeService,
    private readonly sessions: SessionsService,
  ) {}

  sendCode(mobile: string): Promise<void> {
    return this.codes.send(mobile);
  }

  /** The first sign-in creates the account. Returns the session secret. */
  async verifyCode(mobile: string, code: string): Promise<string> {
    await this.codes.consume(mobile, code);
    const user = await this.users
      .findOneAndUpdate(
        { mobile },
        { $setOnInsert: { mobile, roles: ['patient'], active: true } },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    if (!user?.active) throw new ApiException('code_invalid');
    return this.sessions.start(user);
  }
}
