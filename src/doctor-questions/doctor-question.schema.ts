import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';
import { specialtySlugs, type SpecialtySlug } from '../doctors/specialties.js';

export const ageGroups = ['baby', 'child', 'teen', 'adult', 'senior'] as const;
export type AgeGroup = (typeof ageGroups)[number];

/** What one patient asked, in private. */
@Schema({ timestamps: true, collection: 'doctorQuestions' })
export class DoctorQuestion {
  @Prop({ type: SchemaTypes.ObjectId, required: true })
  userId: Types.ObjectId;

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

  createdAt: Date;
}
export type DoctorQuestionDocument = HydratedDocument<DoctorQuestion>;
export const DoctorQuestionSchema =
  SchemaFactory.createForClass(DoctorQuestion);
DoctorQuestionSchema.index({ userId: 1, submissionId: 1 }, { unique: true });
DoctorQuestionSchema.index({ answerId: 1, createdAt: 1 });
