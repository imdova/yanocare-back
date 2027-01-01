import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import {
  StoredFile,
  StoredFileSchema,
} from '../infrastructure/files/stored-file.js';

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

export const paperKinds = ['licence', 'tax_card', 'contract'] as const;
export type PaperKind = (typeof paperKinds)[number];

/** A paper the place gave us. A new one of the same kind replaces it. */
@Schema()
export class Paper extends StoredFile {
  @Prop({ type: String, required: true, enum: paperKinds })
  kind: PaperKind;

  /** As it was called on the computer it came from. */
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: Date, required: true })
  addedAt: Date;
}
const PaperSchema = SchemaFactory.createForClass(Paper);
PaperSchema.add(StoredFileSchema);

/** Who answers for the place when something about the agreement comes up. */
@Schema({ _id: false })
export class ContactPerson {
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, default: '' })
  job: string;

  /** E.164, always +20 */
  @Prop({ type: String, required: true })
  mobile: string;

  @Prop({ type: String })
  email?: string;
}
const ContactPersonSchema = SchemaFactory.createForClass(ContactPerson);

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

  /** YYYY-MM-DD. Needed before a branch opens. */
  @Prop({ type: String })
  licenceEndsOn?: string;

  /** The name on the contract, when it differs from the one patients know. */
  @Prop({ type: String })
  legalName?: string;

  /** Nine digits. */
  @Prop({ type: String })
  taxNumber?: string;

  @Prop({ type: String })
  commercialRegister?: string;

  @Prop({ type: ContactPersonSchema })
  contact?: ContactPerson;

  /** YYYY-MM-DD. The commission itself is in `contracts`. */
  @Prop({ type: String })
  contractFrom?: string;

  @Prop({ type: String })
  contractTo?: string;

  @Prop({ type: [PaperSchema], required: true, default: [] })
  papers: Paper[];
}

export type ProviderDocument = HydratedDocument<Provider>;
export const ProviderSchema = SchemaFactory.createForClass(Provider);
