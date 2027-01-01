import { createHmac, randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import type { Env } from '../config/env.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { hashToken, newToken } from './secret-token.js';
import { StaffMailer } from './staff-mailer.service.js';
import { User, type UserDocument } from './user.schema.js';

const minute = 60_000;
const codeLifetime = 10 * minute;
const maxDevices = 10;
export const deviceLifetime = 90 * 24 * 60 * minute;

/** A work account needs an emailed code the first time on each device. */
@Injectable()
export class StaffDevicesService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly mailer: StaffMailer,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Until a mailbox is set there is no way to send a code. */
  async isKnown(user: UserDocument, device?: string): Promise<boolean> {
    if (!this.mailer.isOn) return true;
    if (!device) return false;
    const found = await this.users.exists({
      _id: user._id,
      devices: {
        $elemMatch: { hash: hashToken(device), until: { $gt: new Date() } },
      },
    });
    return found !== null;
  }

  /** Returns the secret for the device's cookie. */
  async trust(userId: Types.ObjectId): Promise<string> {
    const device = newToken();
    const until = new Date(Date.now() + deviceLifetime);
    await this.users.updateOne(
      { _id: userId },
      {
        $push: {
          devices: {
            $each: [{ hash: hashToken(device), until }],
            $slice: -maxDevices,
          },
        },
      },
    );
    return device;
  }

  /** At most one email a minute. The last code goes on working until then. */
  async sendCode(user: UserDocument): Promise<void> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const now = Date.now();
    const { modifiedCount } = await this.users.updateOne(
      {
        _id: user._id,
        $or: [
          { emailCodeExpiresAt: { $exists: false } },
          {
            emailCodeExpiresAt: { $lte: new Date(now + codeLifetime - minute) },
          },
        ],
      },
      {
        emailCodeHash: this.hash(user._id, code),
        emailCodeExpiresAt: new Date(now + codeLifetime),
      },
    );
    if (modifiedCount === 0) return;
    try {
      await this.mailer.sendCode(user.email!, code);
    } catch (error) {
      await this.forgetCode(user._id);
      throw error;
    }
  }

  /** Each code works once. Wrong ones count as wrong passwords do. */
  async useCode(user: UserDocument, code: string): Promise<void> {
    const used = await this.users.updateOne(
      {
        _id: user._id,
        emailCodeHash: this.hash(user._id, code),
        emailCodeExpiresAt: { $gt: new Date() },
      },
      { $unset: { emailCodeHash: 1, emailCodeExpiresAt: 1 } },
    );
    if (used.modifiedCount === 0) throw new ApiException('code_invalid');
  }

  private async forgetCode(userId: Types.ObjectId): Promise<void> {
    await this.users.updateOne(
      { _id: userId },
      { $unset: { emailCodeHash: 1, emailCodeExpiresAt: 1 } },
    );
  }

  private hash(userId: Types.ObjectId, code: string): string {
    return createHmac('sha256', this.config.get('AUTH_SECRET', { infer: true }))
      .update(`${userId.toString()}:${code}`)
      .digest('hex');
  }
}
