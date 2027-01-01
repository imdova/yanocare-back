import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/** paused - a dispute is open. cancelled - a dispute ended with no commission. */
export const commissionStatuses = ['due', 'paused', 'cancelled'] as const;
export type CommissionStatus = (typeof commissionStatuses)[number];

/** What a place owes for one completed visit. */
@Schema({ collection: 'commissionLines' })
export class CommissionLine {
  @Prop({ type: Types.ObjectId, required: true, unique: true })
  bookingId: Types.ObjectId;

  @Prop({ type: String, required: true })
  code: string;

  @Prop({ type: Types.ObjectId, required: true })
  providerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  branchId: Types.ObjectId;

  /** What the patient paid, in whole piastres. */
  @Prop({ type: Number, required: true })
  baseAmount: number;

  /** From the contract on the day the patient accepted. Empty without one. */
  @Prop({ type: Number, default: null })
  rate: number | null;

  @Prop({ type: Number, default: null })
  amount: number | null;

  @Prop({ type: String, required: true, enum: commissionStatuses })
  status: CommissionStatus;

  @Prop({ type: Date, required: true })
  completedAt: Date;
}

export type CommissionLineDocument = HydratedDocument<CommissionLine>;
export const CommissionLineSchema =
  SchemaFactory.createForClass(CommissionLine);
CommissionLineSchema.index({ completedAt: 1, providerId: 1 });

/** Whole piastres. */
export const commissionOn = (baseAmount: number, rate: number) =>
  Math.round((baseAmount * rate) / 10_000);
