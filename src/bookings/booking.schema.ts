import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { Visit, VisitSchema } from '../visits/visit.schema.js';
import { bookingStatuses, type BookingStatus } from './booking-status.js';

/** What the patient said after the visit. */
@Schema({ _id: false })
export class VisitFeedback {
  @Prop({ type: Boolean, required: true })
  visited: boolean;

  /** False opens a price dispute. */
  @Prop({ type: Boolean })
  priceMatched?: boolean;

  @Prop({ type: Date, required: true })
  at: Date;
}
const VisitFeedbackSchema = SchemaFactory.createForClass(VisitFeedback);

/** One per provider. */
@Schema({ timestamps: true })
export class Booking {
  /** Shown at reception, such as 482175-A. */
  @Prop({ type: String, required: true, unique: true })
  code: string;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  requestId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  quoteId: Types.ObjectId;

  @Prop({ type: VisitSchema, required: true })
  visit: Visit;

  @Prop({ type: String, required: true, enum: bookingStatuses })
  status: BookingStatus;

  /** YYYY-MM-DD. Set while the patient waits for a new time on this day. */
  @Prop({ type: String })
  requestedDate?: string;

  /** Another time the place offered. It waits for the patient's yes. */
  @Prop({ type: Date })
  proposedSlotAt?: Date;

  /** Since when the place has owed an answer. */
  @Prop({ type: Date, required: true })
  askedAt: Date;

  @Prop({ type: Date })
  arrivedAt?: Date;

  @Prop({ type: VisitFeedbackSchema })
  feedback?: VisitFeedback;
}

export type BookingDocument = HydratedDocument<Booking>;
export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ 'visit.branchId': 1, status: 1, 'visit.slotAt': 1 });
