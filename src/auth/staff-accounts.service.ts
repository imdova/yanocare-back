import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { hashPassword } from './password-hash.js';
import { hashToken, newToken } from './secret-token.js';
import { SessionsService } from './sessions.service.js';
import { SignInCodeService } from './sign-in-code.service.js';
import { StaffDevicesService } from './staff-devices.service.js';
import { StaffMailer } from './staff-mailer.service.js';
import type { WorkSession } from './staff-sign-in.service.js';
import { isTeamRole, type StaffRole } from './staff-roles.js';
import { User, type UserDocument } from './user.schema.js';

const hour = 60 * 60 * 1000;
const inviteLifetime = 7 * 24 * hour;
const forgottenLifetime = hour;
/** One email per account in this time, however often someone asks. */
const forgottenEvery = 5 * 60 * 1000;

export interface StaffDetails {
  email: string;
  role: StaffRole;
  name?: string;
  /** Only people who work at a place have these. */
  mobile?: string;
  branchIds: Types.ObjectId[];
  workScreen: string;
}

/** Who may work on the platform. Each person sets a password from a private link. */
@Injectable()
export class StaffAccountsService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly sessions: SessionsService,
    private readonly codes: SignInCodeService,
    private readonly devices: StaffDevicesService,
    private readonly mailer: StaffMailer,
  ) {}

  /** People at a lab, scan centre, clinic or pharmacy. */
  listAtPlaces(): Promise<UserDocument[]> {
    return this.users
      .find({ email: { $exists: true }, active: true, roles: 'provider' })
      .select('+passwordHash')
      .sort({ createdAt: -1 })
      .limit(200)
      .exec();
  }

  /** Our own team, closed accounts too, never moves to a place. */
  async refuseTeam(email: string): Promise<void> {
    const user = await this.users.findOne({ email });
    if (user?.roles.some(isTeamRole)) throw new ApiException('email_taken');
  }

  /** Adds someone or changes their role. Returns the secret for their link. */
  async save({
    email,
    role,
    name,
    mobile,
    branchIds,
    workScreen,
  }: StaffDetails): Promise<string> {
    const before = await this.users.findOne({ email });
    const sameMobile = mobile !== undefined && before?.workMobile === mobile;
    await this.users.updateOne(
      { email },
      {
        $set: {
          roles: role === 'place_manager' ? [role, 'provider'] : [role],
          branchIds,
          workScreen,
          active: true,
          ...(name && { name }),
          ...(mobile && { workMobile: mobile }),
        },
        $unset: {
          ...(!mobile && { workMobile: 1 }),
          ...(!sameMobile && { workMobileConfirmedAt: 1 }),
        },
      },
      { upsert: true },
    );
    return this.invite(email);
  }

  /**
   * A new link, for a first or forgotten password. The old password stops
   * working and the person is signed out everywhere.
   */
  async invite(email: string): Promise<string> {
    const token = newToken();
    const user = await this.users.findOneAndUpdate(
      { email, active: true },
      {
        $set: {
          inviteHash: hashToken(token),
          inviteExpiresAt: new Date(Date.now() + inviteLifetime),
        },
        $unset: { passwordHash: 1, devices: 1 },
      },
    );
    if (!user) throw new ApiException('not_found');
    await this.sessions.endAll(user._id);
    return token;
  }

  /**
   * Anyone can ask, so the old password goes on working and the answer never
   * says whether the email exists. An unused first link is not replaced.
   */
  async forgotten(email: string): Promise<void> {
    const now = Date.now();
    const token = newToken();
    const user = await this.users.findOneAndUpdate(
      {
        email,
        active: true,
        passwordHash: { $exists: true },
        $or: [
          { inviteExpiresAt: { $exists: false } },
          {
            inviteExpiresAt: {
              $lte: new Date(now + forgottenLifetime - forgottenEvery),
            },
          },
        ],
      },
      {
        inviteHash: hashToken(token),
        inviteExpiresAt: new Date(now + forgottenLifetime),
      },
    );
    // Not waited for, so the time taken says nothing either.
    if (user) void this.mailer.sendLink(email, token, 'forgotten');
  }

  /** The account stays closed, because the audit log points to it. */
  async remove(email: string): Promise<void> {
    const user = await this.users.findOneAndUpdate(
      { email },
      {
        $set: { active: false, branchIds: [] },
        $unset: {
          passwordHash: 1,
          inviteHash: 1,
          inviteExpiresAt: 1,
          devices: 1,
        },
      },
    );
    if (user) await this.sessions.endAll(user._id);
  }

  async invited(token: string): Promise<UserDocument> {
    const user = await this.users.findOne({
      inviteHash: hashToken(token),
      inviteExpiresAt: { $gt: new Date() },
      active: true,
    });
    if (!user) throw new ApiException('invite_invalid');
    return user;
  }

  /** Places get messages about visits, so their number is checked once. */
  mustConfirmMobile(user: UserDocument): boolean {
    return Boolean(user.workMobile) && !user.workMobileConfirmedAt;
  }

  async sendCode(token: string): Promise<void> {
    const user = await this.invited(token);
    if (!user.workMobile || !this.mustConfirmMobile(user)) {
      throw new ApiException('invite_invalid');
    }
    await this.codes.send(user.workMobile);
  }

  /** Sets the password, closes the link and signs in on this device only. */
  async accept(
    token: string,
    password: string,
    code?: string,
  ): Promise<WorkSession> {
    const invited = await this.invited(token);
    const confirms = this.mustConfirmMobile(invited);
    if (confirms) {
      if (!code) throw new ApiException('code_invalid');
      await this.codes.consume(invited.workMobile!, code);
    }
    const user = await this.users.findOneAndUpdate(
      // The link works once, even when it is used twice at the same moment.
      { _id: invited._id, inviteHash: hashToken(token), active: true },
      {
        $set: {
          passwordHash: await hashPassword(password),
          wrongPasswords: 0,
          ...(confirms && { workMobileConfirmedAt: new Date() }),
        },
        $unset: {
          inviteHash: 1,
          inviteExpiresAt: 1,
          passwordLockedUntil: 1,
          devices: 1,
        },
      },
      { returnDocument: 'after' },
    );
    if (!user) throw new ApiException('invite_invalid');
    await this.sessions.endAll(user._id);
    return {
      session: await this.sessions.start(user),
      // The link came by email or from an administrator, so no code is needed.
      device: await this.devices.trust(user._id),
    };
  }
}
