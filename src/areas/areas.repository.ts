import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Area, type AreaDocument } from './area.schema.js';

@Injectable()
export class AreasRepository {
  constructor(@InjectModel(Area.name) private readonly areas: Model<Area>) {}

  listActive(): Promise<AreaDocument[]> {
    return this.areas.find({ active: true }).sort({ city: 1, order: 1 }).exec();
  }

  listAll(): Promise<AreaDocument[]> {
    return this.areas.find().sort({ city: 1, order: 1 }).exec();
  }

  setActive(slug: string, active: boolean): Promise<AreaDocument | null> {
    return this.areas.findOneAndUpdate({ slug }, { active }).exec();
  }

  findActiveBySlug(slug: string): Promise<AreaDocument | null> {
    return this.areas.findOne({ slug, active: true }).exec();
  }
}
