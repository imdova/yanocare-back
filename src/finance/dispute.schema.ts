import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/**
 * price       - the patient paid something else
 * not_visited - the place says the visit happened, the patient says it did not
 * visited     - the place says nobody came, the patient says they did
 */
export const disputeReasons = ['price', 'not_visited', 'visited'] as const;
export type DisputeReason = (typeof disputeReasons)[number];

/** The patient and the place do not say the same thing about one visit. */
@Schema({ collection: 'disputes' })
export class Dispute {
  @Prop({ type: Types.ObjectId, required: true, unique: true })
  bookingId: Types.ObjectId;

  @Prop({ type: String, required: true })
  code: string;

  @Prop({ type: Types.ObjectId, required: true })
  branchId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: disputeReasons })
  reason: DisputeReason;

  /** The total both sides agreed to, in whole piastres. */
  @Prop({ type: Number, required: true })
  agreedAmount: number;

  @Prop({ type: Date, required: true })
  openedAt: Date;

  @Prop({ type: Date, default: null })
  resolvedAt: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  resolvedBy?: Types.ObjectId;

  @Prop({ type: String })
  note?: string;
}

export type DisputeDocument = HydratedDocument<Dispute>;
export const DisputeSchema = SchemaFactory.createForClass(Dispute);
DisputeSchema.index({ resolvedAt: 1, openedAt: 1 });
