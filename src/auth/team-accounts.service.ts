import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { SessionsService } from './sessions.service.js';
import { isTeamRole, teamRoles, type TeamRole } from './staff-roles.js';
import { StaffAccountsService } from './staff-accounts.service.js';
import { User, type UserDocument } from './user.schema.js';

export interface Colleague {
  name: string;
  email: string;
  role: TeamRole;
}

export const roleOf = ({ roles }: Pick<User, 'roles'>): TeamRole =>
  roles.find(isTeamRole)!;

/** The accounts of our own team. People at a place are never reached here. */
@Injectable()
export class TeamAccountsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly accounts: StaffAccountsService,
    private readonly sessions: SessionsService,
  ) {}

  /** Closed accounts too, because their history stays. */
  list(): Promise<UserDocument[]> {
    return this.users
      .find({ email: { $exists: true }, roles: { $in: teamRoles } })
      .select('+passwordHash')
      .sort({ createdAt: 1 })
      .exec();
  }

  async require(id: string, active = true): Promise<UserDocument> {
    const user = await this.users.findOne({
      _id: id,
      email: { $exists: true },
      roles: { $in: teamRoles },
      active,
    });
    if (!user) throw new ApiException('colleague_not_found');
    return user;
  }

  /** Returns the secret for their link. Never takes over an open account. */
  async add({ name, email, role }: Colleague): Promise<string> {
    const before = await this.users.findOne({ email });
    if (before && (before.active || !before.roles.some(isTeamRole))) {
      throw new ApiException('email_taken');
    }
    return this.open({ name, email, role });
  }

  /** The same person comes back, with a new password. */
  reopen(user: UserDocument): Promise<string> {
    return this.open({ email: user.email!, role: roleOf(user) });
  }

  /** Works from their next click. The password and devices stay. */
  async change(
    user: UserDocument,
    { name, role }: Pick<Colleague, 'name' | 'role'>,
  ): Promise<void> {
    await this.users.updateOne({ _id: user._id }, { name, roles: [role] });
  }

  /** For a lost device. Each one needs the emailed code again. */
  async signOut(user: UserDocument): Promise<void> {
    await this.users.updateOne({ _id: user._id }, { $unset: { devices: 1 } });
    await this.sessions.endAll(user._id);
  }

  private open(details: Omit<Colleague, 'name'> & { name?: string }) {
    return this.accounts.save({
      ...details,
      branchIds: [],
      workScreen: '/staff',
    });
  }
}
