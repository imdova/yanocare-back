import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';
import {
  StoredFile,
  StoredFileSchema,
} from '../infrastructure/files/stored-file.js';

export const quotedServices = ['surgeries', 'nursing-care'] as const;
export type QuotedService = (typeof quotedServices)[number];

/**
 * submitted  - operations ask places for written prices
 * quoted     - the patient compares
 * chosen     - the patient asked for a call about one of them
 * closed     - someone called
 */
export const quoteStatuses = [
  'submitted',
  'quoted',
  'chosen',
  'closed',
  'cancelled',
] as const;
export type QuoteStatus = (typeof quoteStatuses)[number];

export const startTimes = ['soon', 'month', 'later'] as const;
export type StartTime = (typeof startTimes)[number];

export const careTypes = ['nurse', 'elderly_sitter', 'physiotherapy'] as const;
export type CareType = (typeof careTypes)[number];

/** Only for nursing and care at home. */
@Schema({ _id: false })
export class CarePlan {
  @Prop({ type: String, required: true, enum: careTypes })
  type: CareType;

  @Prop({ type: Number, required: true, min: 1, max: 24 })
  hoursPerDay: number;

  @Prop({ type: Number, required: true, min: 1 })
  days: number;
}
const CarePlanSchema = SchemaFactory.createForClass(CarePlan);

/** Copied from the paper the place sent. What it leaves out stays empty. */
@Schema()
export class WrittenQuote {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  place: string;

  @Prop({ type: String })
  doctor?: string;

  /** Whole piastres, for everything included. */
  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  total: number;

  @Prop({ type: [String], required: true, default: [] })
  includes: string[];

  @Prop({ type: [String], required: true, default: [] })
  excludes: string[];

  @Prop({ type: String })
  stay?: string;

  /** YYYY-MM-DD */
  @Prop({ type: String })
  validUntil?: string;
}
const WrittenQuoteSchema = SchemaFactory.createForClass(WrittenQuote);

@Schema({ timestamps: true, collection: 'quoteRequests' })
export class QuoteRequest {
  /** Such as YQ-482175. */
  @Prop({ type: String, required: true, unique: true })
  reference: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true })
  submissionId: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  patientId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: quotedServices })
  service: QuotedService;

  /** In the patient's words. Removed when the account is deleted. */
  @Prop({ type: String, default: '' })
  need: string;

  @Prop({ type: String })
  details?: string;

  @Prop({ type: CarePlanSchema })
  care?: CarePlan;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  areaId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: startTimes })
  when: StartTime;

  @Prop({ type: [StoredFileSchema], required: true, default: [] })
  files: StoredFile[];

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  locale: 'ar' | 'en';

  @Prop({ type: String, required: true, enum: quoteStatuses })
  status: QuoteStatus;

  @Prop({ type: Date, required: true })
  statusSince: Date;

  @Prop({ type: [WrittenQuoteSchema], required: true, default: [] })
  quotes: WrittenQuote[];

  @Prop({ type: SchemaTypes.ObjectId })
  chosenQuoteId?: Types.ObjectId;

  createdAt: Date;
}

export type QuoteRequestDocument = HydratedDocument<QuoteRequest>;
export const QuoteRequestSchema = SchemaFactory.createForClass(QuoteRequest);
QuoteRequestSchema.index({ userId: 1, submissionId: 1 }, { unique: true });
QuoteRequestSchema.index({ userId: 1, createdAt: -1 });
QuoteRequestSchema.index({ status: 1, statusSince: 1 });
