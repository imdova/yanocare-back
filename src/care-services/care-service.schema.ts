import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import {
  serviceEngines,
  serviceStates,
  type ServiceEngine,
  type ServiceState,
} from './service-state.js';

/** One patient service, such as lab tests or a doctor visit. */
@Schema({ timestamps: true, collection: 'services' })
export class CareService {
  @Prop({ type: String, required: true, unique: true })
  slug: string;

  @Prop({ type: String, required: true })
  nameAr: string;

  @Prop({ type: String, required: true })
  nameEn: string;

  @Prop({ type: String, required: true, enum: serviceEngines })
  engine: ServiceEngine;

  @Prop({ type: Number, required: true })
  order: number;

  /** Used in every area that has no row of its own in `serviceStates`. */
  @Prop({ type: String, required: true, enum: serviceStates })
  defaultState: ServiceState;
}

export type CareServiceDocument = HydratedDocument<CareService>;
export const CareServiceSchema = SchemaFactory.createForClass(CareService);
