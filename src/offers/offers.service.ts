import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, Types } from 'mongoose';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { itemKey } from '../lab-scan-requests/item-key.js';
import type {
  LabScanRequestDocument,
  RequestedItem,
} from '../lab-scan-requests/lab-scan-request.schema.js';
import { LabScanRequestsService } from '../lab-scan-requests/lab-scan-requests.service.js';
import {
  RequestWorkflow,
  requireStatus,
  type RequestChange,
} from '../lab-scan-requests/request-workflow.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import { PlaceNotifier } from '../notifications/place-notifier.js';
import type { SafetyReplies } from '../safety-questions/safety-questions.schemas.js';
import { SafetyQuestionsService } from '../safety-questions/safety-questions.service.js';
import { OfferBuilder } from './offer-builder.js';
import type { SendOffers } from './offers.schemas.js';
import { Quote, type QuoteDocument } from './quote.schema.js';

@Injectable()
export class OffersService {
  constructor(
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    private readonly requests: LabScanRequestsService,
    private readonly workflow: RequestWorkflow,
    private readonly bookings: BookingsRepository,
    private readonly builder: OfferBuilder,
    private readonly notifier: PatientNotifier,
    private readonly placeNotifier: PlaceNotifier,
    private readonly safety: SafetyQuestionsService,
  ) {}

  /** The newest offers, while the patient can still choose from them. */
  async getCurrent(
    userId: Types.ObjectId,
    reference: string,
  ): Promise<QuoteDocument | null> {
    const request = await this.requests.get(userId, reference);
    if (request.status !== 'quoted') return null;
    return this.newest(request._id);
  }

  async send(
    staffUserId: Types.ObjectId,
    reference: string,
    input: SendOffers,
  ): Promise<QuoteDocument> {
    const { quote, request } = await this.publish(
      reference,
      input,
      staffUserId,
    );
    await this.notifier.notify(request, 'offers_ready');
    return quote;
  }

  /**
   * Locks the offers. Publishing again creates a new version. Without a staff
   * member the offers come from price lists, and only a waiting request gets them.
   */
  async publish(
    reference: string,
    input: SendOffers,
    staffUserId?: Types.ObjectId,
  ): Promise<{ quote: QuoteDocument; request: LabScanRequestDocument }> {
    const expiresAt = new Date(input.expiresAt);
    if (expiresAt.getTime() <= Date.now()) {
      throw new ApiException('slot_invalid');
    }
    return this.workflow.change({ reference }, async (change) => {
      const { request, session } = change;
      requireStatus(
        request,
        'submitted',
        'in_review',
        ...(staffUserId ? (['quoted'] as const) : []),
      );
      const wanted = await this.itemsToOffer(request, session);
      const offers = await Promise.all(
        input.offers.map((offer) => this.builder.build(offer, request, wanted)),
      );
      const earlier = await this.newest(request._id, change);
      const [quote] = await this.quotes.create(
        [
          {
            requestId: request._id,
            version: (earlier?.version ?? 0) + 1,
            offers,
            expiresAt,
            sentByUserId: staffUserId,
          },
        ],
        { session },
      );
      request.offersExpireAt = expiresAt;
      await this.workflow.moveTo(
        change,
        'quoted',
        staffUserId ?? request.userId,
        `offers v${quote.version}${staffUserId ? '' : ' from price lists'}`,
      );
      return { quote, request };
    });
  }

  /** Choosing the same offer again changes nothing. */
  async accept(
    userId: Types.ObjectId,
    reference: string,
    offerId: string,
    safety?: SafetyReplies,
  ): Promise<void> {
    const branchIds = await this.workflow.change(
      { userId, reference },
      async (change) => {
        const { request, session } = change;
        const quote = await this.newest(request._id, change);
        if (quote?.acceptedOfferId?.toString() === offerId) return [];
        requireStatus(request, 'quoted');
        const offer = quote?.offers.find((o) => o._id.toString() === offerId);
        // The offers changed after the patient opened the page.
        if (!quote || !offer) throw new ApiException('request_changed');
        const firstSlot = Math.min(...offer.visits.map((v) => +v.slotAt));
        if (Math.min(+quote.expiresAt, firstSlot) <= Date.now()) {
          throw new ApiException('offers_expired');
        }
        const answers = await this.safety.readAnswers(offer.visits, safety);
        quote.acceptedOfferId = offer._id;
        await quote.save({ session });
        await this.bookings.createForVisits(
          request,
          quote._id,
          offer.visits.map((visit, index) => ({
            visit,
            safety: answers[index],
          })),
          session,
        );
        request.offersExpireAt = undefined;
        await this.workflow.moveTo(change, 'accepted', userId);
        return offer.visits.map(({ branchId }) => branchId);
      },
    );
    await Promise.all(branchIds.map((id) => this.placeNotifier.newRequest(id)));
  }

  /** Sends expired offers back to operations for new prices. */
  async refresh(userId: Types.ObjectId, reference: string): Promise<void> {
    await this.workflow.change({ userId, reference }, async (change) => {
      const { request } = change;
      requireStatus(request, 'quoted');
      request.offersExpireAt = undefined;
      await this.workflow.moveTo(
        change,
        'in_review',
        userId,
        'patient asked for new prices',
      );
    });
  }

  /** Items already booked elsewhere stay booked and are not offered again. */
  async itemsToOffer(
    request: LabScanRequestDocument,
    session: ClientSession | null = null,
  ): Promise<RequestedItem[]> {
    const booked = await this.bookings.activeItemKeys(request._id, session);
    return request.items.filter((item) => !booked.has(itemKey(item)));
  }

  newest(
    requestId: Types.ObjectId,
    change?: RequestChange,
  ): Promise<QuoteDocument | null> {
    return this.quotes
      .findOne({ requestId })
      .sort({ version: -1 })
      .session(change?.session ?? null)
      .exec();
  }
}
