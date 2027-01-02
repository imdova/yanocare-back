import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/** The person the visit is for. One account can hold several. */
@Schema({ timestamps: true })
export class Patient {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  ownerUserId: Types.ObjectId;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true, enum: ['self', 'family'] })
  relation: 'self' | 'family';

  /** Taken off the patient's own list. What was sent for them stays. */
  @Prop({ type: Date })
  hiddenAt?: Date;
}

export type PatientDocument = HydratedDocument<Patient>;
export const PatientSchema = SchemaFactory.createForClass(Patient);
PatientSchema.index({ ownerUserId: 1, relation: 1, name: 1 }, { unique: true });
