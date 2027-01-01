import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AreaServiceState } from './area-service-state.schema.js';
import {
  CareService,
  type CareServiceDocument,
} from './care-service.schema.js';
import type { ServiceState } from './service-state.js';

@Injectable()
export class CareServicesRepository {
  constructor(
    @InjectModel(CareService.name)
    private readonly services: Model<CareService>,
    @InjectModel(AreaServiceState.name)
    private readonly areaStates: Model<AreaServiceState>,
  ) {}

  list(): Promise<CareServiceDocument[]> {
    return this.services.find().sort({ order: 1 }).exec();
  }

  findBySlug(slug: string): Promise<CareServiceDocument | null> {
    return this.services.findOne({ slug }).exec();
  }

  listAreaStates(): Promise<AreaServiceState[]> {
    return this.areaStates.find().lean().exec();
  }

  async setDefaultState(slug: string, state: ServiceState): Promise<void> {
    await this.services.updateOne({ slug }, { defaultState: state });
  }

  /** `null` goes back to the default state. */
  async setAreaState(
    serviceId: Types.ObjectId,
    areaId: Types.ObjectId,
    state: ServiceState | null,
  ): Promise<void> {
    if (state === null) {
      await this.areaStates.deleteOne({ serviceId, areaId });
      return;
    }
    await this.areaStates.updateOne(
      { serviceId, areaId },
      { state },
      { upsert: true, runValidators: true },
    );
  }

  /** The states set for one area, keyed by service id. */
  async statesInArea(
    areaId: Types.ObjectId,
  ): Promise<Map<string, ServiceState>> {
    const rows = await this.areaStates.find({ areaId }).lean().exec();
    return new Map(rows.map((row) => [row.serviceId.toString(), row.state]));
  }
}
