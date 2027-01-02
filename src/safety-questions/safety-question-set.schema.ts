import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/** Which scans a question is for. */
export const safetyGroups = ['mri', 'ct', 'contrast'] as const;
export type SafetyGroup = (typeof safetyGroups)[number];

@Schema({ _id: false })
export class SafetyQuestion {
  /** Made by the website. It stays the same while the text is edited. */
  @Prop({ type: String, required: true })
  id: string;

  @Prop({ type: String, required: true, enum: safetyGroups })
  group: SafetyGroup;

  @Prop({ type: String, required: true })
  textAr: string;

  @Prop({ type: String, required: true })
  textEn: string;
}
const SafetyQuestionSchema = SchemaFactory.createForClass(SafetyQuestion);

/** The radiologist who read every question, as an administrator recorded it. */
@Schema({ _id: false })
export class SafetyApproval {
  @Prop({ type: String, required: true })
  doctorName: string;

  @Prop({ type: String, required: true })
  licenceNumber: string;

  /** YYYY-MM-DD */
  @Prop({ type: String, required: true })
  approvedOn: string;

  @Prop({ type: Types.ObjectId, required: true })
  savedByUserId: Types.ObjectId;
}
const SafetyApprovalSchema = SchemaFactory.createForClass(SafetyApproval);

/**
 * One version of the questions. Without an approval it is the draft, and
 * patients never see it. An approved version is never changed.
 */
@Schema({ timestamps: true, collection: 'safetyQuestionSets' })
export class SafetyQuestionSet {
  @Prop({ type: Number, required: true, unique: true })
  version: number;

  @Prop({ type: [SafetyQuestionSchema], required: true })
  questions: SafetyQuestion[];

  @Prop({ type: SafetyApprovalSchema })
  approval?: SafetyApproval;

  updatedAt: Date;
}

export type SafetyQuestionSetDocument = HydratedDocument<SafetyQuestionSet>;
export const SafetyQuestionSetSchema =
  SchemaFactory.createForClass(SafetyQuestionSet);
