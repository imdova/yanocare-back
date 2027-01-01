import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { Visit, VisitSchema } from '../visits/visit.schema.js';

/** One full choice: a lab, a scan centre, or both. */
@Schema()
export class Offer {
  _id: Types.ObjectId;

  /** From the patient's area to the farthest place in the offer. */
  @Prop({ type: Number, required: true, min: 0 })
  distanceKm: number;

  @Prop({ type: [VisitSchema], required: true })
  visits: Visit[];
}
const OfferSchema = SchemaFactory.createForClass(Offer);

/** Locked once sent. A change is a new version, and only the newest one counts. */
@Schema({ timestamps: true })
export class Quote {
  @Prop({ type: Types.ObjectId, required: true, ref: 'LabScanRequest' })
  requestId: Types.ObjectId;

  @Prop({ type: Number, required: true })
  version: number;

  @Prop({ type: [OfferSchema], required: true })
  offers: Offer[];

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  /** Empty when the offers came straight from the price lists. */
  @Prop({ type: Types.ObjectId, ref: 'User' })
  sentByUserId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  acceptedOfferId?: Types.ObjectId;
}

export type QuoteDocument = HydratedDocument<Quote>;
export const QuoteSchema = SchemaFactory.createForClass(Quote);
QuoteSchema.index({ requestId: 1, version: -1 }, { unique: true });
