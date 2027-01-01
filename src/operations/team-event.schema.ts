import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const teamEventKinds = [
  'taken',
  'handed',
  'due_changed',
  'note',
  'closed',
] as const;
export type TeamEventKind = (typeof teamEventKinds)[number];

export const closeReasons = [
  'patient_cancelled',
  'duplicate',
  'unreachable',
  'other',
] as const;
export type CloseReason = (typeof closeReasons)[number];

/** What the team did around a request without moving it. Never shown to places. */
@Schema({ collection: 'teamEvents' })
export class TeamEvent {
  @Prop({ type: Types.ObjectId, required: true, ref: 'LabScanRequest' })
  requestId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: teamEventKinds })
  kind: TeamEventKind;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  actorUserId: Types.ObjectId;

  /** The colleague who got the request. */
  @Prop({ type: Types.ObjectId, ref: 'User' })
  toUserId?: Types.ObjectId;

  @Prop({ type: Date })
  dueAt?: Date;

  @Prop({ type: String, enum: closeReasons })
  closeReason?: CloseReason;

  /** Free text. It can be about the patient, so it goes with the account. */
  @Prop({ type: String })
  text?: string;

  @Prop({ type: Date, required: true })
  at: Date;
}
export const TeamEventSchema = SchemaFactory.createForClass(TeamEvent);
TeamEventSchema.index({ requestId: 1, at: 1 });
