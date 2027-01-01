import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

/** The commission a place agreed to. A new rate is a new row, never an edit. */
@Schema({ collection: 'contracts' })
export class Contract {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Provider' })
  providerId: Types.ObjectId;

  /** In hundredths of a percent, so 10% is 1000. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isInteger })
  rate: number;

  @Prop({ type: Date, required: true })
  validFrom: Date;

  /** Empty while this is the rate today. */
  @Prop({ type: Date, default: null })
  validTo: Date | null;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  savedBy: Types.ObjectId;
}

export type ContractDocument = HydratedDocument<Contract>;
export const ContractSchema = SchemaFactory.createForClass(Contract);
ContractSchema.index(
  { providerId: 1 },
  { unique: true, partialFilterExpression: { validTo: null } },
);
ContractSchema.index({ providerId: 1, validFrom: -1 });
