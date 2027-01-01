import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/** A prescription photo. The file itself is in private storage. */
@Schema({ timestamps: true })
export class Attachment {
  @Prop({
    type: Types.ObjectId,
    required: true,
    ref: 'LabScanRequest',
    index: true,
  })
  requestId: Types.ObjectId;

  @Prop({ type: String, required: true })
  fileKey: string;

  @Prop({ type: String, required: true })
  type: string;

  @Prop({ type: Number, required: true })
  size: number;
}

export type AttachmentDocument = HydratedDocument<Attachment>;
export const AttachmentSchema = SchemaFactory.createForClass(Attachment);
