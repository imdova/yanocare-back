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

export type NewStoredFile = Omit<StoredFile, '_id'>;
