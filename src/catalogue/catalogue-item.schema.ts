import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export const catalogueKinds = ['test', 'scan'] as const;
export type CatalogueKind = (typeof catalogueKinds)[number];

/** One lab test or one scan that a patient can ask for. */
@Schema({ timestamps: true, collection: 'catalogueItems' })
export class CatalogueItem {
  @Prop({ type: String, required: true, unique: true })
  slug: string;

  @Prop({ type: String, required: true, enum: catalogueKinds })
  kind: CatalogueKind;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  /** Names and synonyms after `normalizeSearchText`. */
  @Prop({ type: [String], required: true })
  searchTerms: string[];

  /** The patient must say right or left. */
  @Prop({ type: Boolean, required: true, default: false })
  needsSide: boolean;

  @Prop({ type: Boolean, required: true, default: true })
  active: boolean;
}

export type CatalogueItemDocument = HydratedDocument<CatalogueItem>;
export const CatalogueItemSchema = SchemaFactory.createForClass(CatalogueItem);
CatalogueItemSchema.index({ active: 1, kind: 1 });
