import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { User } from './user.schema.js';

export interface Actor {
  by: 'team' | 'place' | 'patient';
  /** The name or work email of someone in the team. */
  name: string | null;
}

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

  /** The account behind each of these numbers, when it is a patient's. */
  async patientIdsOf(mobiles: string[]): Promise<Map<string, string>> {
    const users = await this.users
      .find({ mobile: { $in: mobiles }, roles: 'patient' })
      .select('mobile')
      .lean();
    return new Map(
      users.map(({ _id, mobile }) => [mobile ?? '', _id.toString()]),
    );
  }

  async emailsOf(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const users = await this.users.find({ _id: { $in: ids } });
    return new Map(users.map((u) => [u._id.toString(), u.email ?? '']));
  }

  /** A way to say who did something. Patients and places are never named. */
  async actorsOf(
    ids: Types.ObjectId[],
  ): Promise<(id: Types.ObjectId) => Actor> {
    const users = await this.users
      .find({ _id: { $in: ids } })
      .select('name email roles')
      .lean();
    const byId = new Map(users.map((user) => [user._id.toString(), user]));
    return (id) => {
      const user = byId.get(id.toString());
      if (!user || user.roles.includes('patient')) {
        return { by: 'patient', name: null };
      }
      if (user.roles.includes('provider')) return { by: 'place', name: null };
      return { by: 'team', name: user.name ?? user.email ?? null };
    };
  }

  /** Colleagues who can follow a patient's request. */
  async followers(): Promise<{ id: string; name: string }[]> {
    const users = await this.users
      .find({
        roles: { $in: ['operations', 'admin'] },
        active: true,
        passwordHash: { $exists: true },
      })
      .select('name email')
      .sort({ name: 1, email: 1 })
      .lean();
    return users.map(({ _id, name, email }) => ({
      id: _id.toString(),
      name: name ?? email ?? '',
    }));
  }

  async rename(userId: Types.ObjectId, name: string): Promise<void> {
    await this.users.updateOne({ _id: userId }, { name });
  }

  /** A new branch goes to the managers who already have all the others. */
  async giveManagers(
    branchId: Types.ObjectId,
    others: Types.ObjectId[],
  ): Promise<void> {
    if (others.length === 0) return;
    await this.users.updateMany(
      { roles: 'place_manager', active: true, branchIds: { $all: others } },
      { $addToSet: { branchIds: branchId } },
    );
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
