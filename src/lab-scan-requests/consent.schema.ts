import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/** Proof of what a patient agreed to. Rows are added, never changed. */
@Schema({ collection: 'consents' })
export class Consent {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId: Types.ObjectId;

  /** Empty for a question to a doctor, which names nobody. */
  @Prop({ type: Types.ObjectId, ref: 'Patient' })
  patientId?: Types.ObjectId;

  /** The request, appointment or order the patient agreed to send. */
  @Prop({ type: Types.ObjectId, required: true })
  requestId: Types.ObjectId;

  @Prop({ type: String, required: true })
  purpose: string;

  @Prop({ type: String, required: true })
  textVersion: string;

  @Prop({ type: Date, required: true })
  givenAt: Date;

  /** True when this row takes an earlier consent back. */
  @Prop({ type: Boolean, required: true, default: false })
  withdrawn: boolean;
}

export const ConsentSchema = SchemaFactory.createForClass(Consent);
