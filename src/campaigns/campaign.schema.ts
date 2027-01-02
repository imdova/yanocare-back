import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export const channels = [
  'facebook',
  'instagram',
  'google',
  'tiktok',
  'other',
] as const;
export type Channel = (typeof channels)[number];

/** Pages of the website that remember the advert. */
export const landingPages = ['offer', 'home', 'tests', 'scans'] as const;
export type LandingPage = (typeof landingPages)[number];

/** One advert, or a few with the same link. */
@Schema({ timestamps: true })
export class Campaign {
  /** So the same form sent twice is saved once. */
  @Prop({ type: String, required: true, unique: true })
  submissionId: string;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true, enum: channels })
  channel: Channel;

  @Prop({ type: String, required: true, enum: landingPages })
  page: LandingPage;

  /**
   * What requests from its link carry, such as "facebook / yc-4f9a1c". It never
   * changes, as the link is already in the advert.
   */
  @Prop({ type: String, required: true, unique: true })
  tracking: string;

  /** YYYY-MM-DD in Cairo, like `endDay`. */
  @Prop({ type: String, required: true })
  startDay: string;

  /** The last day it runs. */
  @Prop({ type: String, default: null })
  endDay: string | null;

  /** Whole piastres, like `spent`. */
  @Prop({ type: Number, default: null })
  budget: number | null;

  /** All that was spent until `spentAt`, as the advert platform shows it. */
  @Prop({ type: Number, required: true, default: 0 })
  spent: number;

  @Prop({ type: Date, default: null })
  spentAt: Date | null;

  @Prop({ type: Date, default: null })
  stoppedAt: Date | null;
}

export type CampaignDocument = HydratedDocument<Campaign>;
export const CampaignSchema = SchemaFactory.createForClass(Campaign);
