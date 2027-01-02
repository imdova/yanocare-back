import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, type HydratedDocument, type Types } from 'mongoose';
import { closeReasons } from '../shared/close.schema.js';
import {
  StoredFile,
  StoredFileSchema,
} from '../infrastructure/files/stored-file.js';

/**
 * submitted  - operations choose a pharmacy
 * checking   - the pharmacist checks the order and prices it
 * priced     - the patient decides
 * accepted   - the pharmacy prepares it, then sends it, then delivers it
 */
export const orderStatuses = [
  'submitted',
  'checking',
  'priced',
  'accepted',
  'preparing',
  'on_the_way',
  'delivered',
  'cancelled',
] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export const deliveryTimes = ['now', 'tonight', 'tomorrow'] as const;
export type DeliveryTime = (typeof deliveryTimes)[number];

/** ask - offer me another brand first. never - leave it out instead. */
export const substituteChoices = ['ask', 'never'] as const;
export type SubstituteChoice = (typeof substituteChoices)[number];

/** Why our team cancelled it. */
export const cancelReasons = ['not_found', ...closeReasons] as const;
export type CancelReason = (typeof cancelReasons)[number];

/** Why a pharmacy gave it back to our team. */
export const declineReasons = [
  'out_of_stock',
  'too_far',
  'closed',
  'other',
] as const;
export type DeclineReason = (typeof declineReasons)[number];

/** As the patient typed it. */
@Schema({ _id: false })
export class WantedMedicine {
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: Number, required: true, min: 1 })
  quantity: number;
}
const WantedMedicineSchema = SchemaFactory.createForClass(WantedMedicine);

/** One line of the pharmacist's answer. */
@Schema()
export class PricedMedicine {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: Number, required: true, min: 1 })
  quantity: number;

  /** Whole piastres for the whole quantity. Empty means not available. */
  @Prop({ type: Number, min: 1, validate: Number.isInteger })
  price?: number;

  /** What was asked for, when this line is another brand of it. */
  @Prop({ type: String })
  insteadOf?: string;

  /** The patient's answer about another brand. */
  @Prop({ type: Boolean, required: true, default: true })
  wanted: boolean;
}
const PricedMedicineSchema = SchemaFactory.createForClass(PricedMedicine);

@Schema({ _id: false })
export class OrderReturn {
  @Prop({ type: String, required: true })
  reason: string;

  @Prop({ type: [String], required: true })
  items: string[];

  @Prop({ type: Date, required: true })
  askedAt: Date;

  /** What the pharmacy said. */
  @Prop({ type: String })
  answer?: string;

  /** Missing on answers from before this was kept. */
  @Prop({ type: Date })
  answeredAt?: Date;

  @Prop({ type: SchemaTypes.ObjectId })
  answeredBy?: Types.ObjectId;
}
const OrderReturnSchema = SchemaFactory.createForClass(OrderReturn);

@Schema({ _id: false })
export class OrderEvent {
  @Prop({ type: String, required: true, enum: orderStatuses })
  to: OrderStatus;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  actorUserId: Types.ObjectId;

  @Prop({ type: Date, required: true })
  at: Date;

  /** The pharmacy it was sent to, or the one that gave it back. */
  @Prop({ type: SchemaTypes.ObjectId })
  branchId?: Types.ObjectId;

  /** Only when our team cancelled it, or a pharmacy gave it back. */
  @Prop({ type: String, enum: [...cancelReasons, ...declineReasons] })
  reason?: CancelReason | DeclineReason;

  /** Free text. It can be about the patient, so it goes with the account. */
  @Prop({ type: String })
  text?: string;
}
const OrderEventSchema = SchemaFactory.createForClass(OrderEvent);

@Schema({ timestamps: true, collection: 'medicineOrders' })
export class MedicineOrder {
  /** Such as YM-482175. */
  @Prop({ type: String, required: true, unique: true })
  reference: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true })
  submissionId: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  patientId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  areaId: Types.ObjectId;

  /** Removed when the patient deletes the account. */
  @Prop({ type: String })
  address?: string;

  @Prop({ type: String, required: true, enum: deliveryTimes })
  deliverAt: DeliveryTime;

  @Prop({ type: String, required: true, enum: substituteChoices })
  substitutes: SubstituteChoice;

  @Prop({ type: [WantedMedicineSchema], required: true })
  items: WantedMedicine[];

  @Prop({ type: [StoredFileSchema], required: true, default: [] })
  files: StoredFile[];

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  locale: 'ar' | 'en';

  @Prop({ type: String, required: true, enum: orderStatuses })
  status: OrderStatus;

  @Prop({ type: Date, required: true })
  statusSince: Date;

  /** The pharmacy that answers. */
  @Prop({ type: SchemaTypes.ObjectId })
  branchId?: Types.ObjectId;

  @Prop({ type: [PricedMedicineSchema], required: true, default: [] })
  lines: PricedMedicine[];

  @Prop({ type: Number, min: 0, validate: Number.isInteger })
  deliveryFee?: number;

  /** From the pharmacist, in their own words. */
  @Prop({ type: String })
  note?: string;

  @Prop({ type: OrderReturnSchema })
  return?: OrderReturn;

  @Prop({ type: [OrderEventSchema], required: true, default: [] })
  events: OrderEvent[];

  @Prop({ type: Number, required: true, default: 0 })
  revision: number;

  createdAt: Date;
}

export type MedicineOrderDocument = HydratedDocument<MedicineOrder>;
export const MedicineOrderSchema = SchemaFactory.createForClass(MedicineOrder);
MedicineOrderSchema.index({ userId: 1, submissionId: 1 }, { unique: true });
MedicineOrderSchema.index({ userId: 1, createdAt: -1 });
MedicineOrderSchema.index({ status: 1, statusSince: 1 });
MedicineOrderSchema.index({ branchId: 1, status: 1, statusSince: 1 });

/** Whole piastres, for what the patient wants, with delivery. */
export function orderTotal({
  lines,
  deliveryFee,
}: Pick<MedicineOrder, 'lines' | 'deliveryFee'>): number {
  return lines.reduce(
    (sum, { price, wanted }) => sum + (wanted ? (price ?? 0) : 0),
    deliveryFee ?? 0,
  );
}
