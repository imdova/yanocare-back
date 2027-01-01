import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { serviceStates, type ServiceState } from './service-state.js';

/** An area that differs from the default state of a service. */
@Schema({ timestamps: true, collection: 'serviceStates' })
export class AreaServiceState {
  @Prop({ type: Types.ObjectId, required: true, ref: 'CareService' })
  serviceId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Area' })
  areaId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: serviceStates })
  state: ServiceState;
}

export const AreaServiceStateSchema =
  SchemaFactory.createForClass(AreaServiceState);
AreaServiceStateSchema.index({ areaId: 1, serviceId: 1 }, { unique: true });
