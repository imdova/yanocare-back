import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import {
  catalogueKinds,
  type CatalogueKind,
} from '../catalogue/catalogue-item.schema.js';
import { Clarification, ClarificationSchema } from './clarification.schema.js';
import { requestStatuses, type RequestStatus } from './request-status.js';

export const bodySides = ['right', 'left'] as const;
export type BodySide = (typeof bodySides)[number];

/** As the prescription says. `unsure` has to be settled before any price. */
export const contrastChoices = ['with', 'without', 'unsure'] as const;
export type Contrast = (typeof contrastChoices)[number];

/** Names are copied, so a later catalogue edit does not change an old request. */
@Schema({ _id: false })
export class RequestedItem {
  @Prop({ type: String, required: true })
  slug: string;

  @Prop({ type: String, required: true, enum: catalogueKinds })
  kind: CatalogueKind;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  @Prop({ type: String, enum: bodySides })
  side?: BodySide;

  /** Only for a scan that can be done both ways. */
  @Prop({ type: String, enum: contrastChoices })
  contrast?: Contrast;
}
const RequestedItemSchema = SchemaFactory.createForClass(RequestedItem);

@Schema({ timestamps: true, collection: 'requests' })
export class LabScanRequest {
  /** What the patient sees and says on the phone, such as YC-482175. */
  @Prop({ type: String, required: true, unique: true })
  reference: string;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  userId: Types.ObjectId;

  /** Made by the website, so sending the same form twice creates one request. */
  @Prop({ type: String, required: true })
  submissionId: string;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Patient' })
  patientId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Area' })
  areaId: Types.ObjectId;

  /** The branch the patient started from. They get its price too, if it can. */
  @Prop({ type: Types.ObjectId })
  wantedBranchId?: Types.ObjectId;

  /** YYYY-MM-DD in Cairo. Empty means the earliest day. */
  @Prop({ type: String })
  preferredDate?: string;

  @Prop({ type: Boolean, required: true })
  homeCollection: boolean;

  @Prop({ type: String })
  homeAddress?: string;

  @Prop({ type: [RequestedItemSchema], required: true })
  items: RequestedItem[];

  @Prop({ type: Number, required: true })
  attachmentCount: number;

  @Prop({ type: String, required: true, enum: ['ar', 'en'] })
  locale: 'ar' | 'en';

  /** The advert that brought the patient, if any. */
  @Prop({ type: String })
  campaign?: string;

  @Prop({ type: String, required: true, enum: requestStatuses })
  status: RequestStatus;

  /** When the request got its current status. */
  @Prop({ type: Date, required: true })
  statusSince: Date;

  /** The colleague who follows it. Empty until someone takes it. */
  @Prop({ type: Types.ObjectId, ref: 'User' })
  ownerUserId?: Types.ObjectId;

  /** Chosen by the team for the current step, instead of the usual time. */
  @Prop({ type: Date })
  dueAt?: Date;

  @Prop({ type: [ClarificationSchema], required: true, default: [] })
  clarifications: Clarification[];

  /** Set while the patient can choose an offer. */
  @Prop({ type: Date })
  offersExpireAt?: Date;

  /** Goes up with every change. See `RequestWorkflow.change`. */
  @Prop({ type: Number, required: true, default: 0 })
  revision: number;

  createdAt: Date;
}

export type LabScanRequestDocument = HydratedDocument<LabScanRequest>;
export const LabScanRequestSchema =
  SchemaFactory.createForClass(LabScanRequest);
LabScanRequestSchema.index({ userId: 1, submissionId: 1 }, { unique: true });
LabScanRequestSchema.index({ userId: 1, createdAt: -1 });
LabScanRequestSchema.index({ status: 1, statusSince: 1 });
LabScanRequestSchema.index({ campaign: 1 }, { sparse: true });
