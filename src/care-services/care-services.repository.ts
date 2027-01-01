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

  /** The states set for one area, keyed by service id. */
  async statesInArea(
    areaId: Types.ObjectId,
  ): Promise<Map<string, ServiceState>> {
    const rows = await this.areaStates.find({ areaId }).lean().exec();
    return new Map(rows.map((row) => [row.serviceId.toString(), row.state]));
  }
}
