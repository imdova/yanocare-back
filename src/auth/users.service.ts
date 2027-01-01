import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { User } from './user.schema.js';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  async mobileOf(userId: Types.ObjectId): Promise<string> {
    const { mobile } = await this.users.findById(userId).orFail();
    if (!mobile) throw new Error('This account has no mobile');
    return mobile;
  }

  async mobilesOf(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const users = await this.users.find({ _id: { $in: ids } });
    return new Map(users.map((u) => [u._id.toString(), u.mobile ?? '']));
  }

  async emailsOf(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const users = await this.users.find({ _id: { $in: ids } });
    return new Map(users.map((u) => [u._id.toString(), u.email ?? '']));
  }

  /** Confirmed numbers of the people who answer for a branch. */
  async mobilesOfBranch(branchId: Types.ObjectId): Promise<string[]> {
    const users = await this.users.find({
      branchIds: branchId,
      roles: 'provider',
      active: true,
      workMobileConfirmedAt: { $exists: true },
    });
    return users.flatMap(({ workMobile }) => workMobile ?? []);
  }

  /** Frees the number and signs nobody in. Old requests keep an empty owner. */
  async forget(userId: Types.ObjectId): Promise<void> {
    await this.users.updateOne(
      { _id: userId },
      { mobile: `deleted:${userId.toString()}`, active: false },
    );
  }

  /**
   * Staff once signed in with a mobile. Work accounts now have an email, so
   * those numbers are patients again, without any access.
   */
  async retireMobileStaff(): Promise<void> {
    await this.users.updateMany(
      { email: { $exists: false }, roles: { $ne: 'patient' } },
      {
        $set: { roles: ['patient'], branchIds: [] },
        $unset: { passwordHash: 1 },
      },
    );
  }
}
