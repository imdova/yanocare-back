import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Paper, PaperSchema } from '../infrastructure/files/stored-file.js';
import { specialtySlugs, type SpecialtySlug } from './specialties.js';

export const doctorRanks = ['specialist', 'consultant'] as const;
export type DoctorRank = (typeof doctorRanks)[number];
export const genders = ['female', 'male'] as const;
export type Gender = (typeof genders)[number];

@Schema({ timestamps: true })
export class Doctor {
  @Prop({ type: String, required: true, unique: true })
  slug: string;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  @Prop({ type: String, required: true, enum: specialtySlugs })
  specialty: SpecialtySlug;

  @Prop({ type: String, required: true, enum: doctorRanks })
  rank: DoctorRank;

  @Prop({ type: String, required: true, enum: genders })
  gender: Gender;

  @Prop({ type: String, default: '' })
  aboutAr: string;

  @Prop({ type: String, default: '' })
  aboutEn: string;

  /** Language codes the doctor speaks, such as ar and en. */
  @Prop({ type: [String], required: true, default: ['ar'] })
  languages: string[];

  /** Checked by an administrator before the doctor is shown. */
  @Prop({ type: String, required: true })
  licenceNumber: string;

  /** YYYY-MM-DD. Needed before the doctor is shown. */
  @Prop({ type: String })
  licenceEndsOn?: string;

  @Prop({ type: PaperSchema })
  licencePaper?: Paper;

  @Prop({ type: Boolean, required: true, default: false })
  verified: boolean;

  /** When an administrator hid a doctor who was shown before. */
  @Prop({ type: Date })
  closedAt?: Date;
}

export type DoctorDocument = HydratedDocument<Doctor>;
export const DoctorSchema = SchemaFactory.createForClass(Doctor);
DoctorSchema.index({ verified: 1, specialty: 1 });
