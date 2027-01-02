import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';

export const userRoles = [
  'patient',
  'operations',
  'provider',
  /** Always together with `provider`, so a manager can do what reception does. */
  'place_manager',
  'catalogue',
  'finance',
  'admin',
] as const;
export type UserRole = (typeof userRoles)[number];

@Schema({ timestamps: true })
export class User {
  /** Patients sign in with it. E.164, always +20 */
  @Prop({ type: String, unique: true, sparse: true })
  mobile?: string;

  /** Work accounts sign in with it. Lower case. */
  @Prop({ type: String, unique: true, sparse: true })
  email?: string;

  /** Work accounts only. What colleagues see beside their work. */
  @Prop({ type: String })
  name?: string;

  @Prop({ type: [String], required: true, enum: userRoles })
  roles: UserRole[];

  /** The branches a lab or scan centre employee works for. */
  @Prop({
    type: [SchemaTypes.ObjectId],
    required: true,
    default: [],
    ref: 'Branch',
  })
  branchIds: Types.ObjectId[];

  /** Where a place gets messages about its visits. Never used to sign in. */
  @Prop({ type: String })
  workMobile?: string;

  @Prop({ type: Date })
  workMobileConfirmedAt?: Date;

  /** SHA-256 of the private link that sets a password. */
  @Prop({ type: String, unique: true, sparse: true, select: false })
  inviteHash?: string;

  @Prop({ type: Date })
  inviteExpiresAt?: Date;

  /** Where this person works, such as /staff or /lab. */
  @Prop({ type: String })
  workScreen?: string;

  @Prop({ type: String, select: false })
  emailCodeHash?: string;

  @Prop({ type: Date })
  emailCodeExpiresAt?: Date;

  /** Devices that gave the emailed code. Only hashes are kept. */
  @Prop({
    type: [{ _id: false, hash: String, until: Date }],
    select: false,
    default: undefined,
  })
  devices?: { hash: string; until: Date }[];

  /** Work accounts only. Scrypt, with its own salt. Never read by default. */
  @Prop({ type: String, select: false })
  passwordHash?: string;

  @Prop({ type: Number, required: true, default: 0 })
  wrongPasswords: number;

  @Prop({ type: Date })
  passwordLockedUntil?: Date;

  /** Work accounts only. */
  @Prop({ type: Date })
  lastSignInAt?: Date;

  @Prop({ type: Boolean, required: true, default: true })
  active: boolean;

  createdAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
