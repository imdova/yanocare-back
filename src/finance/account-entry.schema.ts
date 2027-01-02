import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/**
 * payment - the place paid us
 * charge  - an adjustment that adds to what it owes
 * credit  - an adjustment that takes away from it
 */
export const entryKinds = ['payment', 'charge', 'credit'] as const;
export type EntryKind = (typeof entryKinds)[number];

export const paymentMethods = ['bank', 'instapay', 'cash', 'cheque'] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

/**
 * Money between us and one place, besides the commission itself. A wrong entry
 * is never changed or deleted. It is voided, and a right one is added.
 */
@Schema({ timestamps: true, collection: 'accountEntries' })
export class AccountEntry {
  @Prop({ type: Types.ObjectId, required: true })
  providerId: Types.ObjectId;

  /** Sending the same form twice keeps one entry. */
  @Prop({ type: String, required: true, unique: true })
  submissionId: string;

  @Prop({ type: String, required: true, enum: entryKinds })
  kind: EntryKind;

  /** Whole piastres, always above zero. The kind says which way it goes. */
  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  amount: number;

  /** YYYY-MM-DD in Cairo. It decides the month. */
  @Prop({ type: String, required: true })
  day: string;

  /** Only for a payment. */
  @Prop({ type: String, enum: paymentMethods })
  method?: PaymentMethod;

  /** The number of the transfer or the cheque. */
  @Prop({ type: String })
  reference?: string;

  /** Why, for an adjustment. */
  @Prop({ type: String })
  note?: string;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  actorUserId: Types.ObjectId;

  @Prop({ type: Date, default: null })
  voidedAt: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  voidedBy?: Types.ObjectId;

  @Prop({ type: String })
  voidReason?: string;

  createdAt: Date;
}

export type AccountEntryDocument = HydratedDocument<AccountEntry>;
export const AccountEntrySchema = SchemaFactory.createForClass(AccountEntry);
AccountEntrySchema.index({ providerId: 1, day: 1 });
AccountEntrySchema.index({ day: 1 });
