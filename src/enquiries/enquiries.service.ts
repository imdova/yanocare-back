import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  enquiryConsentVersion,
  type CreateEnquiry,
  type EnquiryList,
} from './enquiries.schemas.js';
import { Enquiry, type EnquiryKind, type PlaceType } from './enquiry.schema.js';

const maxListed = 200;

export interface EnquiryResponse {
  id: string;
  kind: EnquiryKind;
  name: string;
  mobile: string;
  message: string;
  place: {
    name: string;
    type: PlaceType;
    area: LocalizedText | null;
  } | null;
  sentAt: Date;
}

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
    await this.enquiries.create({
      kind,
      name,
      mobile,
      message,
      ...place,
      consentVersion: enquiryConsentVersion,
    });
  }

  /** The longest wait first, or the latest answered first. */
  async list(list: EnquiryList): Promise<EnquiryResponse[]> {
    const open = list === 'open';
    const [rows, areas] = await Promise.all([
      this.enquiries
        .find({ answeredAt: open ? null : { $ne: null } })
        .sort(open ? { createdAt: 1 } : { answeredAt: -1 })
        .limit(maxListed),
      this.areas.namesById(),
    ]);
    return rows.map((row) => ({
      id: row._id.toString(),
      kind: row.kind,
      name: row.name,
      mobile: row.mobile,
      message: row.message,
      place:
        row.placeName && row.placeType
          ? {
              name: row.placeName,
              type: row.placeType,
              area: areas.get(String(row.areaId)) ?? null,
            }
          : null,
      sentAt: row.createdAt,
    }));
  }

  async forget(mobile: string): Promise<void> {
    await this.enquiries.deleteMany({ mobile });
  }

  async markAnswered(id: string, staffId: Types.ObjectId): Promise<void> {
    const row = await this.enquiries.findById(id);
    if (!row) throw new ApiException('not_found');
    if (row.answeredAt) return;
    row.set({ answeredAt: new Date(), answeredBy: staffId });
    await row.save();
  }
}
