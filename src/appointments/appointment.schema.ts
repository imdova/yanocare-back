import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';
import {
  VisitFeedback,
  VisitFeedbackSchema,
  VisitReview,
  VisitReviewSchema,
} from '../bookings/booking.schema.js';
import {
  bookingStatuses,
  type BookingStatus,
} from '../bookings/booking-status.js';
import { visitTypes, type VisitType } from '../doctors/specialties.js';

/** Who moved an appointment, when and why. */
@Schema({ _id: false })
export class AppointmentEvent {
  @Prop({ type: String, required: true, enum: bookingStatuses })
  to: BookingStatus;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  actorUserId: Types.ObjectId;

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: Date, required: true })
  at: Date;
}
const AppointmentEventSchema = SchemaFactory.createForClass(AppointmentEvent);

/** One visit to, or call from, one doctor. Names and price are copied. */
@Schema({ timestamps: true })
export class Appointment {
  /** Shown at reception, such as 731264-D. */
  @Prop({ type: String, required: true, unique: true })
  code: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  userId: Types.ObjectId;

  /** Made by the website, so sending the same form twice books once. */
  @Prop({ type: String, required: true })
  submissionId: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  patientId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  practiceId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  branchId: Types.ObjectId;

  @Prop({ type: String, required: true })
  doctorSlug: string;

  @Prop({ type: String, required: true })
  doctorAr: string;

  @Prop({ type: String, required: true })
  doctorEn: string;

  @Prop({ type: String, required: true, enum: visitTypes })
  type: VisitType;

  /** Whole piastres, as agreed when it was booked. */
  @Prop({ type: Number, required: true, min: 1 })
  fee: number;

  @Prop({ type: Date, required: true })
  slotAt: Date;

  /** False once the time is free for someone else. */
  @Prop({ type: Boolean, required: true, default: true })
  holdsSlot: boolean;

  @Prop({ type: String })
  homeAddress?: string;

  /** In the patient's words. Only the clinic sees it. */
  @Prop({ type: String })
  reason?: string;

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  locale: 'ar' | 'en';

  @Prop({ type: String, required: true, enum: bookingStatuses })
  status: BookingStatus;

  /** Another time the clinic offered. It waits for the patient's yes. */
  @Prop({ type: Date })
  proposedSlotAt?: Date;

  /** Since when the clinic has owed an answer. */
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

  @Prop({ type: [AppointmentEventSchema], required: true, default: [] })
  events: AppointmentEvent[];

  /** Goes up with every change, so two changes never run side by side. */
  @Prop({ type: Number, required: true, default: 0 })
  revision: number;

  createdAt: Date;
}

export type AppointmentDocument = HydratedDocument<Appointment>;
export const AppointmentSchema = SchemaFactory.createForClass(Appointment);
/** The database itself refuses to give one time to two patients. */
AppointmentSchema.index(
  { practiceId: 1, slotAt: 1 },
  { unique: true, partialFilterExpression: { holdsSlot: true } },
);
AppointmentSchema.index({ userId: 1, submissionId: 1 }, { unique: true });
AppointmentSchema.index({ userId: 1, slotAt: -1 });
AppointmentSchema.index({ branchId: 1, status: 1, slotAt: 1 });
