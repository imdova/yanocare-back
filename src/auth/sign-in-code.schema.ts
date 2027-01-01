import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** The one code that is currently valid for a mobile number. */
@Schema({ collection: 'signInCodes' })
export class SignInCode {
  @Prop({ type: String, required: true, unique: true })
  mobile: string;

  @Prop({ type: String, required: true })
  codeHash: string;

  @Prop({ type: Number, required: true })
  attempts: number;

  @Prop({ type: Date, required: true })
  sentAt: Date;

  @Prop({ type: Date, required: true })
  codeExpiresAt: Date;

  /** Codes sent since `windowStartedAt`, which limits how many texts one number gets. */
  @Prop({ type: Number, required: true })
  sentInWindow: number;

  @Prop({ type: Date, required: true })
  windowStartedAt: Date;
}

export const SignInCodeSchema = SchemaFactory.createForClass(SignInCode);
SignInCodeSchema.index({ windowStartedAt: 1 }, { expireAfterSeconds: 7200 });
