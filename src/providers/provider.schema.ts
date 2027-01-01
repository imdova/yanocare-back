import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export const providerTypes = [
  'lab',
  'scan_centre',
  'clinic',
  'pharmacy',
] as const;
export type ProviderType = (typeof providerTypes)[number];

/** The kind of item each place does. Clinics and pharmacies do neither. */
export const itemKindOf: Partial<Record<ProviderType, 'test' | 'scan'>> = {
  lab: 'test',
  scan_centre: 'scan',
};

/** A lab, scan centre, clinic or pharmacy that has an agreement with Yano Care. */
@Schema({ timestamps: true })
export class Provider {
  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  @Prop({ type: String, required: true, enum: providerTypes })
  type: ProviderType;

  /** Checked by an administrator before any branch is verified. */
  @Prop({ type: String, required: true })
  licenceNumber: string;
}

export type ProviderDocument = HydratedDocument<Provider>;
export const ProviderSchema = SchemaFactory.createForClass(Provider);
