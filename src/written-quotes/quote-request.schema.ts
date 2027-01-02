import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';
import { closeReasons } from '../shared/close.schema.js';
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
 * closed     - someone called, and it ended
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

/** waiting - no answer yet. quoted - its paper arrived. */
export const askedStates = ['waiting', 'quoted', 'declined'] as const;
export type AskedState = (typeof askedStates)[number];

/** A hospital or a care company that our team asked for a price. */
@Schema()
export class AskedPlace {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true, enum: askedStates, default: 'waiting' })
  state: AskedState;

  @Prop({ type: Date, required: true })
  askedAt: Date;
}
const AskedPlaceSchema = SchemaFactory.createForClass(AskedPlace);

/**
 * arranged     - a visit with the place is arranged, outside Yano Care
 * other_quotes - none of these fits, so we ask more places
 * not_going    - the patient will not continue
 * no_answer    - we call again
 */
export const callResults = [
  'arranged',
  'other_quotes',
  'not_going',
  'no_answer',
] as const;
export type CallResult = (typeof callResults)[number];

/** Why our team cancelled it. */
export const quoteCancelReasons = ['no_quotes', ...closeReasons] as const;
export type QuoteCancelReason = (typeof quoteCancelReasons)[number];

export const quoteEventKinds = [
  'asked',
  'declined',
  'quoted',
  'chosen',
  'called',
  'cancelled',
] as const;
export type QuoteEventKind = (typeof quoteEventKinds)[number];

/** Requests from before this was kept have no events. */
@Schema({ _id: false })
export class QuoteEvent {
  @Prop({ type: String, required: true, enum: quoteEventKinds })
  kind: QuoteEventKind;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  actorUserId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;

  /** The place it was about. */
  @Prop({ type: String })
  place?: string;

  @Prop({ type: String, enum: callResults })
  result?: CallResult;

  /** Only when our team cancelled it. */
  @Prop({ type: String, enum: quoteCancelReasons })
  reason?: QuoteCancelReason;

  /** Free text. It can be about the patient, so it goes with the account. */
  @Prop({ type: String })
  text?: string;
}
const QuoteEventSchema = SchemaFactory.createForClass(QuoteEvent);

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

  @Prop({ type: [AskedPlaceSchema], required: true, default: [] })
  asked: AskedPlace[];

  @Prop({ type: [QuoteEventSchema], required: true, default: [] })
  events: QuoteEvent[];

  createdAt: Date;
}

export type QuoteRequestDocument = HydratedDocument<QuoteRequest>;
export const QuoteRequestSchema = SchemaFactory.createForClass(QuoteRequest);
QuoteRequestSchema.index({ userId: 1, submissionId: 1 }, { unique: true });
QuoteRequestSchema.index({ userId: 1, createdAt: -1 });
QuoteRequestSchema.index({ status: 1, statusSince: 1 });
