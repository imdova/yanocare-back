import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ServiceInterest } from './service-interest.schema.js';

@Injectable()
export class ServiceInterestsRepository {
  constructor(
    @InjectModel(ServiceInterest.name)
    private readonly interests: Model<ServiceInterest>,
  ) {}

  async forget(mobile: string): Promise<void> {
    await this.interests.deleteMany({ mobile }).exec();
  }

  /** The same mobile asking twice for one service and area keeps one record. */
  async save(interest: ServiceInterest): Promise<void> {
    const { serviceId, areaId, mobile, ...details } = interest;
    await this.interests
      .updateOne(
        { serviceId, areaId, mobile },
        { $set: details },
        { upsert: true, runValidators: true },
      )
      .exec();
  }
}
