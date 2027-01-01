import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { hashPassword, isPassword } from './password-hash.js';
import { SessionsService, type NewSession } from './sessions.service.js';
import { User } from './user.schema.js';

const maxWrong = 5;
const lockFor = 15 * 60 * 1000;

/** Work accounts sign in with an email and a password. */
@Injectable()
export class StaffSignInService {
  /** Compared when there is no account, so both answers take the same time. */
  private readonly decoy = hashPassword('nobody has this password');

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly sessions: SessionsService,
  ) {}

  /** One answer for every failure, so nobody learns which emails exist. */
  async signIn(email: string, password: string): Promise<NewSession> {
    const user = await this.users
      .findOne({ email, active: true, passwordHash: { $exists: true } })
      .select('+passwordHash');
    // Counted before checking, so many guesses at once cannot slip through.
    const mayTry = user !== null && (await this.countTry(user._id));
    const stored = user?.passwordHash ?? (await this.decoy);
    const isRight = await isPassword(password, stored);
    if (!user || !mayTry || !isRight) {
      throw new ApiException('staff_sign_in_failed');
    }
    await this.users.updateOne(
      { _id: user._id },
      { $set: { wrongPasswords: 0 }, $unset: { passwordLockedUntil: 1 } },
    );
    return this.sessions.start(user);
  }

  private async countTry(userId: Types.ObjectId): Promise<boolean> {
    const now = new Date();
    await this.users.updateOne(
      { _id: userId, passwordLockedUntil: { $lte: now } },
      { $set: { wrongPasswords: 0 }, $unset: { passwordLockedUntil: 1 } },
    );
    const counted = await this.users.findOneAndUpdate(
      { _id: userId, wrongPasswords: { $lt: maxWrong } },
      {
        $inc: { wrongPasswords: 1 },
        // Starts again with every try, and only matters once the count is full.
        $set: { passwordLockedUntil: new Date(now.getTime() + lockFor) },
      },
    );
    return counted !== null;
  }
}
