import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/** When patients can come, by the clock in Cairo. */
@Schema({ _id: false })
export class OpeningHours {
  /** HH:MM */
  @Prop({ type: String, required: true })
  opensAt: string;

  @Prop({ type: String, required: true })
  closesAt: string;

  /** 0 is Sunday. */
  @Prop({ type: [Number], required: true })
  closedDays: number[];
}
const OpeningHoursSchema = SchemaFactory.createForClass(OpeningHours);

@Schema({ timestamps: true })
export class Branch {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Provider', index: true })
  providerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Area' })
  areaId: Types.ObjectId;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  @Prop({ type: String, required: true })
  addressAr: string;

  @Prop({ type: String, required: true })
  addressEn: string;

  @Prop({ type: Number, required: true, min: -90, max: 90 })
  latitude: number;

  @Prop({ type: Number, required: true, min: -180, max: 180 })
  longitude: number;

  @Prop({ type: String, required: true })
  phone: string;

  /** Needed before its price list can make offers by itself. */
  @Prop({ type: OpeningHoursSchema })
  hours?: OpeningHours;

  /** Whole piastres. Empty means the lab does not visit homes. */
  @Prop({ type: Number, min: 0, validate: Number.isInteger })
  homeCollectionFee?: number;

  /** Companies it accepts. The prices on the platform are without insurance. */
  @Prop({ type: [String], required: true, default: [] })
  insurers: string[];

  /** Set by an administrator after checking the licence. Needed before any offer. */
  @Prop({ type: Boolean, required: true, default: false })
  verified: boolean;

  /** Set when an administrator closed it, and not for one that never opened. */
  @Prop({ type: Date })
  closedAt?: Date;
}

export type BranchDocument = HydratedDocument<Branch>;
export const BranchSchema = SchemaFactory.createForClass(Branch);
BranchSchema.index({ areaId: 1, verified: 1 });
