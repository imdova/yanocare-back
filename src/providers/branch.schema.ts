import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

@Schema({ timestamps: true })
export class Branch {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Provider', index: true })
  providerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Area' })
  areaId: Types.ObjectId;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  @Prop({ type: String, required: true })
  addressAr: string;

  @Prop({ type: String, required: true })
  addressEn: string;

  @Prop({ type: Number, required: true, min: -90, max: 90 })
  latitude: number;

  @Prop({ type: Number, required: true, min: -180, max: 180 })
  longitude: number;

  @Prop({ type: String, required: true })
  phone: string;

  /** Set by an administrator after checking the licence. Needed before any offer. */
  @Prop({ type: Boolean, required: true, default: false })
  verified: boolean;
}

export type BranchDocument = HydratedDocument<Branch>;
export const BranchSchema = SchemaFactory.createForClass(Branch);
BranchSchema.index({ areaId: 1, verified: 1 });
