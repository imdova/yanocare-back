import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/** A patient who asked to be told when a listed service opens in their area. */
@Schema({ timestamps: true, collection: 'serviceInterests' })
export class ServiceInterest {
  @Prop({ type: Types.ObjectId, required: true, ref: 'CareService' })
  serviceId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Area' })
  areaId: Types.ObjectId;

  @Prop({ type: String, required: true })
  name: string;

  /** E.164, always +20 */
  @Prop({ type: String, required: true })
  mobile: string;

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  locale: 'ar' | 'en';

  /** Which wording the patient agreed to, and when. */
  @Prop({ type: String, required: true })
  consentVersion: string;

  @Prop({ type: Date, required: true })
  consentedAt: Date;
}

export const ServiceInterestSchema =
  SchemaFactory.createForClass(ServiceInterest);
ServiceInterestSchema.index(
  { serviceId: 1, areaId: 1, mobile: 1 },
  { unique: true },
);
ServiceInterestSchema.index({ areaId: 1, serviceId: 1, createdAt: -1 });
