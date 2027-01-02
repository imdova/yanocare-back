import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';

/** One stretch of work in a week, by the clock in Cairo. */
@Schema({ _id: false })
export class WorkingHours {
  /** 0 is Sunday. */
  @Prop({ type: Number, required: true, min: 0, max: 6 })
  day: number;

  /** HH:MM */
  @Prop({ type: String, required: true })
  from: string;

  @Prop({ type: String, required: true })
  to: string;
}
export const WorkingHoursSchema = SchemaFactory.createForClass(WorkingHours);

/** Whole piastres. Empty means the doctor does not offer that type here. */
@Schema({ _id: false })
export class Fees {
  @Prop({ type: Number, min: 1, validate: Number.isInteger })
  clinic?: number;

  @Prop({ type: Number, min: 1, validate: Number.isInteger })
  call?: number;

  @Prop({ type: Number, min: 1, validate: Number.isInteger })
  home?: number;
}
const FeesSchema = SchemaFactory.createForClass(Fees);

/** One doctor at one clinic: prices, hours and insurance belong to the pair. */
@Schema({ timestamps: true })
export class Practice {
  @Prop({ type: SchemaTypes.ObjectId, required: true, ref: 'Doctor' })
  doctorId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, required: true, ref: 'Branch' })
  branchId: Types.ObjectId;

  @Prop({ type: FeesSchema, required: true })
  fees: Fees;

  /** Days in which seeing the doctor again costs nothing. 0 means none. */
  @Prop({ type: Number, required: true, default: 0 })
  followUpDays: number;

  @Prop({ type: [String], required: true, default: [] })
  insurers: string[];

  @Prop({ type: [WorkingHoursSchema], required: true, default: [] })
  hours: WorkingHours[];

  @Prop({ type: Number, required: true, default: 30 })
  minutesPerVisit: number;

  /** YYYY-MM-DD. */
  @Prop({ type: [String], required: true, default: [] })
  daysOff: string[];

  /** Where the doctor goes for home visits. */
  @Prop({ type: [SchemaTypes.ObjectId], required: true, default: [] })
  homeAreaIds: Types.ObjectId[];

  @Prop({ type: Boolean, required: true, default: true })
  active: boolean;
}

export type PracticeDocument = HydratedDocument<Practice>;
export const PracticeSchema = SchemaFactory.createForClass(Practice);
PracticeSchema.index({ doctorId: 1, branchId: 1 }, { unique: true });
PracticeSchema.index({ branchId: 1 });
