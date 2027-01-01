import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

export const interestStatuses = [
  'new',
  'called',
  'booked',
  'not_interested',
] as const;
export type InterestStatus = (typeof interestStatuses)[number];

/** What the team did after the patient left a number. Rows are never changed. */
@Schema({ _id: false })
export class FollowUp {
  @Prop({ type: String, enum: interestStatuses })
  to?: InterestStatus;

  @Prop({ type: String })
  note?: string;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  actorUserId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;
}
const FollowUpSchema = SchemaFactory.createForClass(FollowUp);

/** A patient who asked to be told when a listed service opens in their area. */
@Schema({ timestamps: true, collection: 'serviceInterests' })
export class ServiceInterest {
  @Prop({ type: Types.ObjectId, required: true, ref: 'CareService' })
  serviceId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Area' })
  areaId: Types.ObjectId;

  @Prop({ type: String, required: true })
  name: string;

  /** E.164, always +20 */
  @Prop({ type: String, required: true })
  mobile: string;

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  locale: 'ar' | 'en';

  /** Which wording the patient agreed to, and when. */
  @Prop({ type: String, required: true })
  consentVersion: string;

  @Prop({ type: Date, required: true })
  consentedAt: Date;

  /** Rows from before the team followed up have none, and count as new. */
  @Prop({
    type: String,
    required: true,
    enum: interestStatuses,
    default: 'new',
  })
  status: InterestStatus;

  @Prop({ type: [FollowUpSchema], required: true, default: [] })
  followUps: FollowUp[];

  createdAt: Date;
}

export type ServiceInterestDocument = HydratedDocument<ServiceInterest>;
export const ServiceInterestSchema =
  SchemaFactory.createForClass(ServiceInterest);
ServiceInterestSchema.index(
  { serviceId: 1, areaId: 1, mobile: 1 },
  { unique: true },
);
ServiceInterestSchema.index({ areaId: 1, serviceId: 1, createdAt: -1 });
ServiceInterestSchema.index({ status: 1, createdAt: 1 });

/** Matches a status, and for `new` also the rows that never had one. */
export const withStatus = (
  status: InterestStatus,
): { status: { $in: (InterestStatus | null)[] } } => ({
  status: { $in: status === 'new' ? ['new', null] : [status] },
});
