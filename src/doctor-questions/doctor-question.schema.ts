import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';
import { specialtySlugs, type SpecialtySlug } from '../doctors/specialties.js';

export const ageGroups = ['baby', 'child', 'teen', 'adult', 'senior'] as const;
export type AgeGroup = (typeof ageGroups)[number];

/** Why it was closed with no answer. The patient reads what to do instead. */
export const questionCloseReasons = [
  'urgent',
  'needs_visit',
  'not_medical',
  'duplicate',
] as const;
export type QuestionCloseReason = (typeof questionCloseReasons)[number];

export const questionEventKinds = [
  'sent',
  'published',
  'kept_private',
  'edited',
  'unpublished',
  'closed',
] as const;
export type QuestionEventKind = (typeof questionEventKinds)[number];

@Schema({ _id: false })
export class QuestionEvent {
  @Prop({ type: String, required: true, enum: questionEventKinds })
  kind: QuestionEventKind;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  actorUserId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;

  /** Who it was sent to, or whose answer it is. */
  @Prop({ type: SchemaTypes.ObjectId })
  doctorId?: Types.ObjectId;
}
const QuestionEventSchema = SchemaFactory.createForClass(QuestionEvent);

/** What one patient asked, in private. */
@Schema({ timestamps: true, collection: 'doctorQuestions' })
export class DoctorQuestion {
  /** Gone when the account is deleted and only the public answer stays. */
  @Prop({ type: SchemaTypes.ObjectId })
  userId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  submissionId: string;

  @Prop({ type: String, required: true, enum: specialtySlugs })
  specialty: SpecialtySlug;

  @Prop({ type: String, required: true })
  text: string;

  @Prop({ type: String, required: true, enum: ageGroups })
  ageGroup: AgeGroup;

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  locale: 'ar' | 'en';

  @Prop({ type: SchemaTypes.ObjectId, ref: 'DoctorAnswer' })
  answerId?: Types.ObjectId;

  /** The doctor who has it, or who answered it. */
  @Prop({ type: SchemaTypes.ObjectId })
  doctorId?: Types.ObjectId;

  @Prop({ type: Date })
  sentAt?: Date;

  @Prop({ type: String, enum: questionCloseReasons })
  closeReason?: QuestionCloseReason;

  @Prop({ type: Date })
  closedAt?: Date;

  @Prop({ type: [QuestionEventSchema], required: true, default: [] })
  events: QuestionEvent[];

  createdAt: Date;
}
export type DoctorQuestionDocument = HydratedDocument<DoctorQuestion>;
export const DoctorQuestionSchema =
  SchemaFactory.createForClass(DoctorQuestion);
DoctorQuestionSchema.index({ userId: 1, submissionId: 1 }, { unique: true });
DoctorQuestionSchema.index({ answerId: 1, createdAt: 1 });
