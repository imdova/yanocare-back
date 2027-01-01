import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Session } from './session.schema.js';
import { User, type UserDocument } from './user.schema.js';

export const sessionLifetime = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  /** Returns the secret for the cookie. Only its hash is stored. */
  async start(user: UserDocument): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.sessions.create({
      tokenHash: hash(token),
      userId: user._id,
      expiresAt: new Date(Date.now() + sessionLifetime),
    });
    return token;
  }

  async findUser(token: string): Promise<UserDocument | null> {
    const session = await this.sessions
      .findOne({ tokenHash: hash(token), expiresAt: { $gt: new Date() } })
      .lean()
      .exec();
    if (!session) return null;
    return this.users.findOne({ _id: session.userId, active: true }).exec();
  }

  async end(token: string): Promise<void> {
    await this.sessions.deleteOne({ tokenHash: hash(token) }).exec();
  }
}

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
