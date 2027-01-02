import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import {
  enquiryConsentVersion,
  type CreateEnquiry,
} from './enquiries.schemas.js';
import { Enquiry } from './enquiry.schema.js';

@Injectable()
export class EnquiriesService {
  constructor(
    @InjectModel(Enquiry.name) private readonly enquiries: Model<Enquiry>,
    private readonly areas: AreasService,
  ) {}

  async add(input: CreateEnquiry): Promise<void> {
    const { kind, name, mobile, message } = input;
    const place = input.kind === 'partner' && {
      placeName: input.placeName,
      placeType: input.placeType,
      areaId: (await this.areas.requireBySlug(input.area))._id,
    };
    const about = input.kind === 'contact' && {
      topic: input.topic,
      reference: input.reference,
    };
    await this.enquiries.create({
      kind,
      name,
      mobile,
      message,
      ...place,
      ...about,
      consentVersion: enquiryConsentVersion,
    });
  }

  /** What this number wrote, for the file of someone who asks for it. */
  async export(mobile: string): Promise<object[]> {
    const rows = await this.enquiries.find({ mobile }).sort({ createdAt: 1 });
    return rows.map(
      ({ kind, name, message, reference, placeName, createdAt }) => ({
        kind,
        name,
        message,
        reference: reference ?? null,
        place: placeName ?? null,
        at: createdAt,
      }),
    );
  }

  async forget(mobile: string): Promise<void> {
    await this.enquiries.deleteMany({ mobile });
  }
}
