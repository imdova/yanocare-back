import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { hashToken, newToken } from './secret-token.js';
import { Session, type SessionDocument } from './session.schema.js';
import { User, type UserDocument } from './user.schema.js';

const hour = 60 * 60 * 1000;
const patientLifetime = 30 * 24 * hour;
/** People who see patient data give their password again every work day. */
const staffLifetime = 12 * hour;

export interface NewSession {
  /** The secret for the cookie. Only its hash is stored. */
  token: string;
  lifetime: number;
}

export interface SignedIn {
  session: SessionDocument;
  user: UserDocument;
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async start(user: UserDocument): Promise<NewSession> {
    const token = newToken();
    const isPatient = user.roles.includes('patient');
    const lifetime = isPatient ? patientLifetime : staffLifetime;
    await this.sessions.create({
      tokenHash: hashToken(token),
      userId: user._id,
      expiresAt: new Date(Date.now() + lifetime),
    });
    if (!isPatient) {
      await this.users.updateOne(
        { _id: user._id },
        { lastSignInAt: new Date() },
      );
    }
    return { token, lifetime };
  }

  async find(token: string): Promise<SignedIn | null> {
    const session = await this.sessions.findOne({
      tokenHash: hashToken(token),
      expiresAt: { $gt: new Date() },
    });
    const user =
      session &&
      (await this.users.findOne({ _id: session.userId, active: true }));
    return user ? { session, user } : null;
  }

  /** Ends every session of one person, on every device. */
  async endAll(userId: Types.ObjectId): Promise<void> {
    await this.sessions.deleteMany({ userId });
  }

  async end(token: string): Promise<void> {
    await this.sessions.deleteOne({ tokenHash: hashToken(token) }).exec();
  }
}
