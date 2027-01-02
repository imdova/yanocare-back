import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/** What a branch charges for one item. A change adds a row and closes the old one. */
@Schema({ collection: 'prices' })
export class BranchPrice {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Branch' })
  branchId: Types.ObjectId;

  @Prop({ type: String, required: true })
  slug: string;

  /** Whole piastres. */
  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  price: number;

  /** What the price does not cover, in the provider's words. */
  @Prop({ type: String, default: '' })
  exclusions: string;

  @Prop({ type: String, default: '' })
  preparation: string;

  @Prop({ type: Date, required: true })
  validFrom: Date;

  /** Empty while this is the branch's price today. */
  @Prop({ type: Date, default: null })
  validTo: Date | null;

  /** When the branch last said this price is right. */
  @Prop({ type: Date, required: true })
  checkedAt: Date;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  savedBy: Types.ObjectId;

  /** Who replaced or removed it. Missing on rows closed before this was kept. */
  @Prop({ type: Types.ObjectId, ref: 'User' })
  closedBy?: Types.ObjectId;
}

export type BranchPriceDocument = HydratedDocument<BranchPrice>;
export const BranchPriceSchema = SchemaFactory.createForClass(BranchPrice);
BranchPriceSchema.index(
  { branchId: 1, slug: 1 },
  { unique: true, partialFilterExpression: { validTo: null } },
);
BranchPriceSchema.index({ slug: 1, validTo: 1, checkedAt: -1 });
BranchPriceSchema.index({ branchId: 1, validFrom: -1 });
