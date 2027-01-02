import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const auditActions = [
  'prescription_viewed',
  /** Someone at a place. */
  'staff_changed',
  'staff_added',
  'staff_renamed',
  'role_changed',
  'staff_signed_out',
  'staff_closed',
  'staff_reopened',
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
  'rules_changed',
  'safety_changed',
  'article_changed',
  'article_published',
  'article_hidden',
  'article_deleted',
] as const;
export type AuditAction = (typeof auditActions)[number];

/** What an entry is about, so that one kind can be read alone. */
export const auditGroups = {
  private: [
    'prescription_viewed',
    'order_file_viewed',
    'quote_file_viewed',
    'interests_exported',
    'patient_searched',
    'patient_file_opened',
    'account_deleted',
  ],
  access: [
    'staff_changed',
    'password_reset',
    'staff_added',
    'staff_renamed',
    'role_changed',
    'staff_signed_out',
    'staff_closed',
    'staff_reopened',
  ],
  places: [
    'place_changed',
    'branch_changed',
    'branch_opened',
    'branch_closed',
    'prices_changed',
    'contract_changed',
    'doctor_changed',
    'doctor_opened',
    'doctor_closed',
  ],
  settings: [
    'service_changed',
    'area_changed',
    'catalogue_changed',
    'campaign_changed',
    'rules_changed',
    'safety_changed',
    'article_changed',
    'article_published',
    'article_hidden',
    'article_deleted',
  ],
} as const satisfies Record<string, AuditAction[]>;
export type AuditGroup = keyof typeof auditGroups;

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
AuditLogSchema.index({ at: -1 });
