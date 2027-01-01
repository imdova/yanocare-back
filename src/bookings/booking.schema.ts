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
export const VisitFeedbackSchema = SchemaFactory.createForClass(VisitFeedback);

/** Only for a completed visit. The price is asked about separately. */
@Schema({ _id: false })
export class VisitReview {
  @Prop({ type: Number, required: true, min: 1, max: 5 })
  rating: number;

  @Prop({ type: String, default: '' })
  comment: string;

  @Prop({ type: Date, required: true })
  at: Date;
}
export const VisitReviewSchema = SchemaFactory.createForClass(VisitReview);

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

  /** When the message of the evening before was sent. */
  @Prop({ type: Date })
  remindedAt?: Date;

  @Prop({ type: VisitFeedbackSchema })
  feedback?: VisitFeedback;

  @Prop({ type: VisitReviewSchema })
  review?: VisitReview;

  createdAt: Date;
}

export type BookingDocument = HydratedDocument<Booking>;
export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ 'visit.branchId': 1, status: 1, 'visit.slotAt': 1 });
