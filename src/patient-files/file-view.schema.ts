import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const viewReasons = [
  'patient_called',
  'following_work',
  'complaint',
  'data_request',
  'other',
] as const;
export type ViewReason = (typeof viewReasons)[number];

/** Who opened a patient's file, and why. Rows are added, never changed. */
@Schema({ collection: 'patientFileViews' })
export class FileView {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  actorUserId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  patientUserId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: viewReasons })
  reason: ViewReason;

  /** Free text. It goes when the patient deletes the account. */
  @Prop({ type: String })
  text?: string;

  @Prop({ type: Date, required: true })
  at: Date;
}
export const FileViewSchema = SchemaFactory.createForClass(FileView);
FileViewSchema.index({ patientUserId: 1, at: -1 });
FileViewSchema.index({ actorUserId: 1, at: -1 });
