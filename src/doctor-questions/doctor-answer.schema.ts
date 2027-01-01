import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';
import { specialtySlugs, type SpecialtySlug } from '../doctors/specialties.js';

/**
 * A verified doctor's answer. The question is rewritten by the team, so it
 * holds nothing that can name the patient. It is not linked back to them.
 */
@Schema({ timestamps: true, collection: 'doctorAnswers' })
export class DoctorAnswer {
  @Prop({ type: String, required: true, enum: specialtySlugs })
  specialty: SpecialtySlug;

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  language: 'ar' | 'en';

  @Prop({ type: String, required: true })
  question: string;

  @Prop({ type: String, required: true })
  answer: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  doctorId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  reviewedAt: Date;

  /** False when only the patient who asked may read it. */
  @Prop({ type: Boolean, required: true })
  isPublic: boolean;

  /** Made comparable, for search. */
  @Prop({ type: String, required: true })
  searchText: string;
}
export type DoctorAnswerDocument = HydratedDocument<DoctorAnswer>;
export const DoctorAnswerSchema = SchemaFactory.createForClass(DoctorAnswer);
DoctorAnswerSchema.index({ isPublic: 1, specialty: 1, reviewedAt: -1 });
