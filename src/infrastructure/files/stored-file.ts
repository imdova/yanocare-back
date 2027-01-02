import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Types } from 'mongoose';

/** A private photo or PDF that belongs to one record. */
@Schema()
export class StoredFile {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  fileKey: string;

  @Prop({ type: String, required: true })
  type: string;

  @Prop({ type: Number, required: true })
  size: number;
}
export const StoredFileSchema = SchemaFactory.createForClass(StoredFile);

/** A paper someone gave the team, such as a licence. A new one replaces it. */
@Schema()
export class Paper extends StoredFile {
  /** As it was called on the computer it came from. */
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: Date, required: true })
  addedAt: Date;
}
export const PaperSchema = SchemaFactory.createForClass(Paper);
PaperSchema.add(StoredFileSchema);

export type NewStoredFile = Omit<StoredFile, '_id'>;
