import { Injectable } from '@nestjs/common';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../auth/users.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import {
  toStaffBookingResponse,
  type StaffBookingResponse,
} from '../bookings/staff-booking.response.js';
import { PrivateFiles } from '../infrastructure/files/private-files.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  shownStatus,
  toItemResponse,
  type ItemResponse,
} from '../lab-scan-requests/lab-scan-request.response.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import {
  LabScanRequestsRepository,
  type CampaignCount,
} from '../lab-scan-requests/lab-scan-requests.repository.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import {
  toOffersResponse,
  type OffersResponse,
} from '../offers/offers.response.js';
import { OffersService } from '../offers/offers.service.js';
import { queueGroups, type QueueGroup } from './operations.schemas.js';

/** Who has to do the next step. */
const statusesOf: Record<QueueGroup, RequestStatus[]> = {
  ours: ['submitted', 'in_review'],
  patient: ['needs_answer', 'quoted'],
  places: ['accepted'],
  booked: ['confirmed'],
  done: ['completed', 'no_show', 'cancelled'],
};

export interface QueueRow {
  reference: string;
  status: RequestStatus;
  statusSince: string;
  area: LocalizedText | null;
  itemCount: number;
  attachmentCount: number;
}

export interface QueueResponse {
  counts: Record<QueueGroup, number>;
  requests: QueueRow[];
}

export interface RequestFileResponse extends QueueRow {
  createdAt: string;
  patient: { name: string; mobile: string };
  preferredDate: string | null;
  homeCollection: boolean;
  homeAddress: string | null;
  items: ItemResponse[];
  /** What the next offers must cover. */
  itemsToOffer: ItemResponse[];
  attachments: { id: string; type: string }[];
  questions: { question: string; answer: string | null }[];
  offers: OffersResponse | null;
  bookings: StaffBookingResponse[];
}

/** What the operations team sees. */
@Injectable()
export class RequestQueueService {
  constructor(
    private readonly requests: LabScanRequestsRepository,
    private readonly bookings: BookingsRepository,
    private readonly offers: OffersService,
    private readonly areas: AreasService,
    private readonly users: UsersService,
    private readonly files: PrivateFiles,
    private readonly audit: AuditService,
  ) {}

  /** Open work shows the longest wait first. Finished work shows the newest. */
  async list(group: QueueGroup): Promise<QueueResponse> {
    const [requests, counts, areas] = await Promise.all([
      this.requests.listByStatus(statusesOf[group], group === 'done' ? -1 : 1),
      this.requests.countByStatus(),
      this.areas.namesById(),
    ]);
    const count = (name: QueueGroup) =>
      statusesOf[name].reduce((sum, s) => sum + (counts.get(s) ?? 0), 0);
    return {
      counts: Object.fromEntries(
        queueGroups.map((name) => [name, count(name)]),
      ) as Record<QueueGroup, number>,
      requests: requests.map((request) => toRow(request, areas)),
    };
  }

  async get(reference: string): Promise<RequestFileResponse> {
    const request = await this.requests.findByReference(reference);
    if (!request) throw new ApiException('request_not_found');
    const [contacts, mobile, attachments, bookings, quote, toOffer, areas] =
      await Promise.all([
        this.requests.contacts([request._id]),
        this.users.mobileOf(request.userId),
        this.requests.listAttachments(request._id),
        this.bookings.listForRequest(request._id),
        this.offers.newest(request._id),
        this.offers.itemsToOffer(request),
        this.areas.namesById(),
      ]);
    const name = contacts.get(request._id.toString())?.name ?? '';
    const homeAddress = request.homeAddress ?? null;
    return {
      ...toRow(request, areas),
      createdAt: request.createdAt.toISOString(),
      patient: { name, mobile },
      preferredDate: request.preferredDate ?? null,
      homeCollection: request.homeCollection,
      homeAddress,
      items: request.items.map(toItemResponse),
      itemsToOffer: toOffer.map(toItemResponse),
      attachments: attachments.map(({ _id, type }) => ({
        id: _id.toString(),
        type,
      })),
      questions: request.clarifications.map(({ questionAr, answer }) => ({
        question: questionAr,
        answer: answer ?? null,
      })),
      offers:
        quote && request.status === 'quoted' ? toOffersResponse(quote) : null,
      bookings: bookings.map((booking) =>
        toStaffBookingResponse(booking, { name, mobile, homeAddress }),
      ),
    };
  }

  campaigns(): Promise<CampaignCount[]> {
    return this.requests.countByCampaign();
  }

  /** Every view is written down before the file is opened. */
  async openPrescription(
    actor: UserDocument,
    id: string,
  ): Promise<{ content: Buffer; type: string }> {
    const attachment = await this.requests.findAttachment(id);
    if (!attachment) throw new ApiException('not_found');
    await this.audit.record(actor._id, 'prescription_viewed', id);
    return {
      content: await this.files.read(attachment.fileKey),
      type: attachment.type,
    };
  }
}

function toRow(
  request: LabScanRequestDocument,
  areas: Map<string, LocalizedText>,
): QueueRow {
  return {
    reference: request.reference,
    status: shownStatus(request),
    statusSince: request.statusSince.toISOString(),
    area: areas.get(request.areaId.toString()) ?? null,
    itemCount: request.items.length,
    attachmentCount: request.attachmentCount,
  };
}
