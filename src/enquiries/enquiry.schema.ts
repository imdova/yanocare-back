import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

export const enquiryKinds = ['partner', 'contact'] as const;
export type EnquiryKind = (typeof enquiryKinds)[number];

export const placeTypes = [
  'lab',
  'scan_centre',
  'clinic',
  'pharmacy',
  'other',
] as const;
export type PlaceType = (typeof placeTypes)[number];

/** Someone who wrote to the team: a place that wants to join, or a visitor. */
@Schema({ timestamps: true })
export class Enquiry {
  @Prop({ type: String, required: true, enum: enquiryKinds })
  kind: EnquiryKind;

  @Prop({ type: String, required: true })
  name: string;

  /** E.164, always +20 */
  @Prop({ type: String, required: true })
  mobile: string;

  @Prop({ type: String, default: '' })
  message: string;

  /** Only for a place that wants to join. */
  @Prop({ type: String })
  placeName?: string;

  @Prop({ type: String, enum: placeTypes })
  placeType?: PlaceType;

  @Prop({ type: Types.ObjectId, ref: 'Area' })
  areaId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  consentVersion: string;

  @Prop({ type: Date, default: null })
  answeredAt: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  answeredBy?: Types.ObjectId;

  createdAt: Date;
}

export type EnquiryDocument = HydratedDocument<Enquiry>;
export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
EnquirySchema.index({ answeredAt: 1, createdAt: -1 });
