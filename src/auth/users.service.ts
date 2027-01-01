import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { User, type UserDocument, type UserRole } from './user.schema.js';

export type StaffRole = Exclude<UserRole, 'patient'>;

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  async mobileOf(userId: Types.ObjectId): Promise<string> {
    return (await this.users.findById(userId).orFail()).mobile;
  }

  async mobilesOf(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const users = await this.users.find({ _id: { $in: ids } });
    return new Map(users.map((u) => [u._id.toString(), u.mobile]));
  }

  /** Mobile numbers of the people who answer for a branch. */
  async mobilesOfBranch(branchId: Types.ObjectId): Promise<string[]> {
    const users = await this.users.find({
      branchIds: branchId,
      roles: 'provider',
      active: true,
    });
    return users.map(({ mobile }) => mobile);
  }

  /** Frees the number and signs nobody in. Old requests keep an empty owner. */
  async forget(userId: Types.ObjectId): Promise<void> {
    await this.users.updateOne(
      { _id: userId },
      { mobile: `deleted:${userId.toString()}`, active: false },
    );
  }

  listStaff(): Promise<UserDocument[]> {
    return this.users
      .find({ roles: { $ne: 'patient' } })
      .sort({ createdAt: -1 })
      .limit(200)
      .exec();
  }

  /**
   * Gives a number one staff role, or takes it back with `null`. A staff
   * number is not used as a patient too, so the two never mix.
   */
  async setRole(
    mobile: string,
    role: StaffRole | null,
    branchIds: Types.ObjectId[] = [],
  ): Promise<void> {
    await this.users.updateOne(
      { mobile },
      {
        $set: {
          roles: [role ?? 'patient'],
          branchIds: role === 'provider' ? branchIds : [],
        },
        $setOnInsert: { mobile, active: true },
      },
      { upsert: true },
    );
  }
}
