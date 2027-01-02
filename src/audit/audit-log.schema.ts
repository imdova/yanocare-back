import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const auditActions = [
  'prescription_viewed',
  'staff_changed',
  'password_reset',
  'place_changed',
  'branch_changed',
  'branch_opened',
  'branch_closed',
  'prices_changed',
  'contract_changed',
  'service_changed',
  'area_changed',
  'catalogue_changed',
  'account_deleted',
  'doctor_changed',
  'doctor_opened',
  'doctor_closed',
  'order_file_viewed',
  'quote_file_viewed',
  'interests_exported',
  'patient_searched',
  'patient_file_opened',
  'campaign_changed',
] as const;
export type AuditAction = (typeof auditActions)[number];

/** What staff did with private data or access. Rows are added, never changed. */
@Schema({ collection: 'auditLogs' })
export class AuditLog {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  actorUserId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: auditActions })
  action: AuditAction;

  /** The record it was about. */
  @Prop({ type: String, required: true })
  entity: string;

  @Prop({ type: Date, required: true })
  at: Date;
}
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ entity: 1, at: -1 });
