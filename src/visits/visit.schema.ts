import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type {
  BodySide,
  Contrast,
} from '../lab-scan-requests/lab-scan-request.schema.js';
import {
  providerTypes,
  type ProviderType,
} from '../providers/provider.schema.js';

/** One item at one branch. Names and prices are copied, never looked up again. */
@Schema({ _id: false })
export class VisitLine {
  @Prop({ type: String, required: true })
  slug: string;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  @Prop({ type: String })
  side?: BodySide;

  @Prop({ type: String })
  contrast?: Contrast;

  /** Whole piastres. Empty means the branch does not offer this item. */
  @Prop({ type: Number, min: 1, validate: Number.isInteger })
  price?: number;
}
const VisitLineSchema = SchemaFactory.createForClass(VisitLine);

/** One trip to one branch, as offered to the patient and then booked. */
@Schema({ _id: false })
export class Visit {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Branch' })
  branchId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: providerTypes })
  providerType: ProviderType;

  @Prop({ type: String, required: true })
  providerAr: string;

  @Prop({ type: String, required: true })
  providerEn: string;

  @Prop({ type: String, required: true })
  branchAr: string;

  @Prop({ type: String, required: true })
  branchEn: string;

  @Prop({ type: String, required: true })
  addressAr: string;

  @Prop({ type: String, required: true })
  addressEn: string;

  @Prop({ type: Number, required: true })
  latitude: number;

  @Prop({ type: Number, required: true })
  longitude: number;

  @Prop({ type: String, required: true })
  phone: string;

  @Prop({ type: Date, required: true })
  slotAt: Date;

  @Prop({ type: [VisitLineSchema], required: true })
  lines: VisitLine[];

  /** Whole piastres. Set when the sample is taken at home. */
  @Prop({ type: Number, min: 0, validate: Number.isInteger })
  homeCollectionFee?: number;

  /** What the price does not cover, in the provider's words. */
  @Prop({ type: String })
  exclusionsAr?: string;

  @Prop({ type: String })
  exclusionsEn?: string;

  /** The provider's own preparation note. We never write one. */
  @Prop({ type: String })
  preparationAr?: string;

  @Prop({ type: String })
  preparationEn?: string;
}
export const VisitSchema = SchemaFactory.createForClass(Visit);
