import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { requestStatuses, type RequestStatus } from './request-status.js';

/** Who moved a request, when and why. Rows are added, never changed. */
@Schema({ collection: 'statusEvents' })
export class StatusEvent {
  @Prop({ type: Types.ObjectId, required: true, ref: 'LabScanRequest' })
  requestId: Types.ObjectId;

  @Prop({ type: String, enum: requestStatuses })
  from?: RequestStatus;

  @Prop({ type: String, required: true, enum: requestStatuses })
  to: RequestStatus;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  actorUserId: Types.ObjectId;

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: Date, required: true })
  at: Date;
}

export const StatusEventSchema = SchemaFactory.createForClass(StatusEvent);
StatusEventSchema.index({ requestId: 1, at: 1 });
