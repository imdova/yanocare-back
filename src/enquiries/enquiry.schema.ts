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

/** What it is about. The visitor says it, and the team can correct it. */
export const enquiryTopics = [
  'complaint',
  'question',
  'order',
  'suggestion',
  'other',
] as const;
export type EnquiryTopic = (typeof enquiryTopics)[number];

/** After these two we call again on a day that the team chooses. */
export const laterResults = ['call_again', 'no_answer'] as const;
/** What a call can end with, for each kind of message. */
export const callResults = {
  contact: ['solved', ...laterResults, 'spam'],
  partner: ['joining', ...laterResults, 'not_suitable'],
} as const;
export type CallResult = (typeof callResults)[EnquiryKind][number];
const allResults = [...new Set(Object.values(callResults).flat())];

/** One call, or the message opened again. Never changed afterwards. */
@Schema({ _id: false })
export class EnquiryEvent {
  @Prop({ type: String, required: true, enum: ['called', 'reopened'] })
  kind: 'called' | 'reopened';

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  actorUserId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;

  @Prop({ type: String, enum: allResults })
  result?: CallResult;

  /** YYYY-MM-DD */
  @Prop({ type: String })
  callOn?: string;

  @Prop({ type: String })
  note?: string;
}
const EnquiryEventSchema = SchemaFactory.createForClass(EnquiryEvent);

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

  @Prop({ type: String, enum: enquiryTopics })
  topic?: EnquiryTopic;

  /** The request or booking it is about, as the visitor typed it. */
  @Prop({ type: String })
  reference?: string;

  /** The day to call again, as YYYY-MM-DD in Cairo. */
  @Prop({ type: String })
  callOn?: string;

  /** When nothing was left to do. */
  @Prop({ type: Date, default: null })
  answeredAt: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  answeredBy?: Types.ObjectId;

  /** Messages from before this was kept have none. */
  @Prop({ type: [EnquiryEventSchema], required: true, default: [] })
  events: EnquiryEvent[];

  createdAt: Date;
}

export type EnquiryDocument = HydratedDocument<Enquiry>;
export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
EnquirySchema.index({ answeredAt: 1, createdAt: -1 });
