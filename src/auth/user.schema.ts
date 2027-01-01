import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';

export const userRoles = [
  'patient',
  'operations',
  'provider',
  'catalogue',
  'finance',
  'admin',
] as const;
export type UserRole = (typeof userRoles)[number];

@Schema({ timestamps: true })
export class User {
  /** E.164, always +20 */
  @Prop({ type: String, required: true, unique: true })
  mobile: string;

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

  /** Staff only. Scrypt, with its own salt. Never read by default. */
  @Prop({ type: String, select: false })
  passwordHash?: string;

  @Prop({ type: Number, required: true, default: 0 })
  wrongPasswords: number;

  @Prop({ type: Date })
  passwordLockedUntil?: Date;

  @Prop({ type: Boolean, required: true, default: true })
  active: boolean;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
