import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter, Types } from 'mongoose';
import {
  ServiceInterest,
  withStatus,
  type FollowUp,
  type InterestStatus,
  type ServiceInterestDocument,
} from './service-interest.schema.js';

export interface InterestFilter {
  serviceId?: Types.ObjectId;
  areaId?: Types.ObjectId;
  status?: InterestStatus;
  mobile?: string;
}

export interface InterestCount {
  serviceId: string;
  areaId: string;
  count: number;
}

type NewInterest = Omit<ServiceInterest, 'status' | 'followUps' | 'createdAt'>;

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
  async save(interest: NewInterest): Promise<void> {
    const { serviceId, areaId, mobile, ...details } = interest;
    const same = { serviceId, areaId, mobile };
    await this.interests
      .updateOne(same, { $set: details }, { upsert: true, runValidators: true })
      .exec();
    // Asking again means they changed their mind.
    await this.interests
      .updateOne({ ...same, status: 'not_interested' }, { status: 'new' })
      .exec();
  }

  /** The latest first. */
  async find(
    filter: InterestFilter,
    { skip, limit }: { skip: number; limit: number },
  ): Promise<{ total: number; rows: ServiceInterestDocument[] }> {
    const { status, ...exact } = filter;
    const query: QueryFilter<ServiceInterest> = {
      ...Object.fromEntries(
        Object.entries(exact).filter(([, value]) => value !== undefined),
      ),
      ...(status && withStatus(status)),
    };
    const [total, rows] = await Promise.all([
      this.interests.countDocuments(query),
      this.interests
        .find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit),
    ]);
    return { total, rows };
  }

  async countByServiceAndArea(): Promise<InterestCount[]> {
    const rows = await this.interests.aggregate<{
      _id: { serviceId: Types.ObjectId; areaId: Types.ObjectId };
      count: number;
    }>([
      {
        $group: {
          _id: { serviceId: '$serviceId', areaId: '$areaId' },
          count: { $sum: 1 },
        },
      },
    ]);
    return rows.map(({ _id, count }) => ({
      serviceId: _id.serviceId.toString(),
      areaId: _id.areaId.toString(),
      count,
    }));
  }

  async followUp(id: string, step: FollowUp): Promise<boolean> {
    const { matchedCount } = await this.interests.updateOne(
      { _id: id },
      {
        ...(step.to && { $set: { status: step.to } }),
        $push: { followUps: step },
      },
      { runValidators: true },
    );
    return matchedCount === 1;
  }

  /** Only the ones nobody called yet, so a later answer is never undone. */
  async markCalled(ids: string[], step: FollowUp): Promise<void> {
    await this.interests.updateMany(
      { _id: { $in: ids }, ...withStatus('new') },
      { $set: { status: 'called' }, $push: { followUps: step } },
    );
  }
}
