import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ timestamps: true })
export class Area {
  @Prop({ type: String, required: true, unique: true })
  slug: string;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  /** City slug. New cities are added as data, not as code. */
  @Prop({ type: String, required: true })
  city: string;

  /** The middle of the area, for distances shown to patients. */
  @Prop({ type: Number, required: true })
  latitude: number;

  @Prop({ type: Number, required: true })
  longitude: number;

  @Prop({ type: Number, required: true })
  order: number;

  @Prop({ type: Boolean, required: true, default: true })
  active: boolean;
}

export type AreaDocument = HydratedDocument<Area>;
export const AreaSchema = SchemaFactory.createForClass(Area);
AreaSchema.index({ active: 1, city: 1, order: 1 });
