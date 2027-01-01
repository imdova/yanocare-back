import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export const clarificationAnswers = ['yes', 'no', 'unsure'] as const;
export type ClarificationAnswer = (typeof clarificationAnswers)[number];

/** One question about an unclear line in the prescription. */
@Schema({ _id: false })
export class Clarification {
  @Prop({ type: String, required: true })
  questionAr: string;

  @Prop({ type: String })
  questionEn?: string;

  @Prop({ type: Date, required: true })
  askedAt: Date;

  @Prop({ type: String, enum: clarificationAnswers })
  answer?: ClarificationAnswer;

  @Prop({ type: Date })
  answeredAt?: Date;
}
export const ClarificationSchema = SchemaFactory.createForClass(Clarification);
