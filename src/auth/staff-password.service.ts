import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { hashPassword, isPassword } from './password-hash.js';
import type { SessionDocument } from './session.schema.js';
import { SessionsService } from './sessions.service.js';
import { User, type UserDocument } from './user.schema.js';

const maxWrong = 5;
const lockFor = 15 * 60 * 1000;
/** A first password needs a mobile code from the last few minutes. */
const freshFor = 15 * 60 * 1000;

/** `none` means this person is not staff. */
export type StaffAccess = 'none' | 'new_password' | 'password' | 'open';

/** The second step for staff, after the mobile code. */
@Injectable()
export class StaffPasswordService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly sessions: SessionsService,
  ) {}

  async accessOf(
    user: UserDocument,
    session: SessionDocument,
  ): Promise<StaffAccess> {
    if (user.roles.every((role) => role === 'patient')) return 'none';
    if (session.staffUntil && session.staffUntil > new Date()) return 'open';
    return (await this.hashOf(user._id)) ? 'password' : 'new_password';
  }

  async create(
    user: UserDocument,
    session: SessionDocument,
    password: string,
  ): Promise<void> {
    if (Date.now() - session.createdAt.getTime() > freshFor) {
      await session.deleteOne();
      throw new ApiException('sign_in_required');
    }
    const { modifiedCount } = await this.users.updateOne(
      {
        _id: user._id,
        roles: { $ne: 'patient' },
        passwordHash: { $exists: false },
      },
      { passwordHash: await hashPassword(password), wrongPasswords: 0 },
    );
    if (modifiedCount === 0) throw new ApiException('password_needed');
    await this.sessions.openStaffScreens(session);
  }

  async check(
    user: UserDocument,
    session: SessionDocument,
    password: string,
  ): Promise<void> {
    // Counted before checking, so many guesses at once cannot slip through.
    const counted = await this.users.findOneAndUpdate(
      {
        _id: user._id,
        $or: [
          { passwordLockedUntil: { $exists: false } },
          { passwordLockedUntil: { $lte: new Date() } },
        ],
        wrongPasswords: { $lt: maxWrong },
      },
      { $inc: { wrongPasswords: 1 } },
      { returnDocument: 'after' },
    );
    if (!counted) return this.refuseOrUnlock(user, session, password);

    const stored = await this.hashOf(user._id);
    if (!stored || !(await isPassword(password, stored))) {
      if (counted.wrongPasswords >= maxWrong) {
        await this.users.updateOne(
          { _id: user._id },
          { passwordLockedUntil: new Date(Date.now() + lockFor) },
        );
      }
      throw new ApiException('password_wrong');
    }
    await this.users.updateOne(
      { _id: user._id },
      { $set: { wrongPasswords: 0 }, $unset: { passwordLockedUntil: 1 } },
    );
    await this.sessions.openStaffScreens(session);
  }

  /** For a forgotten password, or a lost phone. Signs the person out everywhere. */
  async reset(mobile: string): Promise<void> {
    const user = await this.users.findOneAndUpdate(
      { mobile },
      {
        $set: { wrongPasswords: 0 },
        $unset: { passwordHash: 1, passwordLockedUntil: 1 },
      },
    );
    if (user) await this.sessions.endAll(user._id);
  }

  /** After the lock ends, the count starts again. */
  private async refuseOrUnlock(
    user: UserDocument,
    session: SessionDocument,
    password: string,
  ): Promise<void> {
    const unlocked = await this.users.findOneAndUpdate(
      { _id: user._id, passwordLockedUntil: { $lte: new Date() } },
      { $set: { wrongPasswords: 0 }, $unset: { passwordLockedUntil: 1 } },
    );
    if (!unlocked) throw new ApiException('password_locked');
    return this.check(user, session, password);
  }

  private async hashOf(userId: Types.ObjectId): Promise<string | undefined> {
    const user = await this.users.findById(userId).select('+passwordHash');
    return user?.passwordHash;
  }
}
