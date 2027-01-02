import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const safetyReplies = ['yes', 'no', 'unsure'] as const;
export type SafetyReply = (typeof safetyReplies)[number];

/** The question is copied, so a later version does not change what was asked. */
@Schema({ _id: false })
export class SafetyAnswer {
  @Prop({ type: String, required: true })
  textAr: string;

  @Prop({ type: String, required: true })
  textEn: string;

  @Prop({ type: String, required: true, enum: safetyReplies })
  reply: SafetyReply;
}
const SafetyAnswerSchema = SchemaFactory.createForClass(SafetyAnswer);

/** What the patient told one scan centre before it confirmed. */
@Schema({ _id: false })
export class SafetyAnswers {
  @Prop({ type: Number, required: true })
  version: number;

  @Prop({ type: [SafetyAnswerSchema], required: true })
  answers: SafetyAnswer[];

  /** When the centre said that it read them. */
  @Prop({ type: Date })
  reviewedAt?: Date;

  @Prop({ type: Types.ObjectId })
  reviewedByUserId?: Types.ObjectId;
}
export const SafetyAnswersSchema = SchemaFactory.createForClass(SafetyAnswers);

/** Anything but a plain no is for the centre to judge, never for us. */
export const needsReview = ({ answers }: SafetyAnswers): boolean =>
  answers.some(({ reply }) => reply !== 'no');
