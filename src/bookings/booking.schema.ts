import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import {
  SafetyAnswers,
  SafetyAnswersSchema,
} from '../safety-questions/safety-answers.schema.js';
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

/**
 * solved     - nothing is left to do
 * call_place - the place has to explain or repair something
 * no_answer  - the patient did not pick up
 */
export const reviewOutcomes = ['solved', 'call_place', 'no_answer'] as const;
export type ReviewOutcome = (typeof reviewOutcomes)[number];

/** One call about a review. Rows are added, never changed. */
@Schema({ _id: false })
export class ReviewFollowUp {
  @Prop({ type: String, required: true, enum: reviewOutcomes })
  outcome: ReviewOutcome;

  @Prop({ type: String })
  note?: string;

  @Prop({ type: Types.ObjectId, required: true })
  actorUserId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;
}
const ReviewFollowUpSchema = SchemaFactory.createForClass(ReviewFollowUp);

/** Only for a completed visit. The price is asked about separately. */
@Schema({ _id: false })
export class VisitReview {
  @Prop({ type: Number, required: true, min: 1, max: 5 })
  rating: number;

  @Prop({ type: String, default: '' })
  comment: string;

  @Prop({ type: Date, required: true })
  at: Date;

  /** For the team. The rating and the comment stay as the patient wrote them. */
  @Prop({ type: [ReviewFollowUpSchema], default: undefined })
  followUps?: ReviewFollowUp[];

  /** Set once a call settled it. */
  @Prop({ type: Date })
  solvedAt?: Date;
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

  /** Only for scans that ask for it. */
  @Prop({ type: SafetyAnswersSchema })
  safety?: SafetyAnswers;

  @Prop({ type: VisitFeedbackSchema })
  feedback?: VisitFeedback;

  @Prop({ type: VisitReviewSchema })
  review?: VisitReview;

  createdAt: Date;
}

export type BookingDocument = HydratedDocument<Booking>;
export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ 'visit.branchId': 1, status: 1, 'visit.slotAt': 1 });
