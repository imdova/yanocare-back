import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import type { UserDocument } from '../auth/user.schema.js';
import { CommissionsService } from '../finance/commissions.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { LabScanRequestsService } from '../lab-scan-requests/lab-scan-requests.service.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import {
  RequestWorkflow,
  type RequestChange,
  type RequestFilter,
} from '../lab-scan-requests/request-workflow.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import { PlaceNotifier } from '../notifications/place-notifier.js';
import { needsReview } from '../safety-questions/safety-answers.schema.js';
import { cairoDate, isBookableDate } from '../shared/cairo-date.js';
import { visitTotal } from '../visits/visit-total.js';
import { requestStatusFrom, type BookingStatus } from './booking-status.js';
import type { BookingDocument } from './booking.schema.js';
import {
  BookingsRepository,
  type BookingFilter,
} from './bookings.repository.js';
import type { BookingFeedback, Review, Slot } from './bookings.schemas.js';

/** One visit, and the staff member changing it. */
export interface StaffAction {
  actor: UserDocument;
  code: string;
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly bookings: BookingsRepository,
    private readonly requests: LabScanRequestsService,
    private readonly workflow: RequestWorkflow,
    private readonly commissions: CommissionsService,
    private readonly patientNotifier: PatientNotifier,
    private readonly placeNotifier: PlaceNotifier,
  ) {}

  async list(
    userId: Types.ObjectId,
    reference: string,
  ): Promise<BookingDocument[]> {
    const request = await this.requests.get(userId, reference);
    return this.bookings.listForRequest(request._id);
  }

  async cancelRequest(
    userId: Types.ObjectId,
    reference: string,
  ): Promise<void> {
    await this.cancel({ userId, reference }, userId, 'patient cancelled');
  }

  /** For the team, such as when the patient cancels by phone. */
  async closeRequest(
    actorUserId: Types.ObjectId,
    reference: string,
  ): Promise<LabScanRequestDocument> {
    const { request } = await this.cancel(
      { reference },
      actorUserId,
      'team closed',
    );
    await this.patientNotifier.notify(request, 'closed');
    return request;
  }

  /** Cancels what has not happened yet. Visits already made stay as they are. */
  private cancel(
    filter: RequestFilter,
    actorUserId: Types.ObjectId,
    reason: 'patient cancelled' | 'team closed',
  ): Promise<RequestChange> {
    return this.workflow.change(filter, async (change) => {
      const { request, session } = change;
      // A patient may press the button twice. The team closes once.
      if (request.status === 'cancelled' && reason === 'patient cancelled') {
        return change;
      }
      if (['completed', 'no_show', 'cancelled'].includes(request.status)) {
        throw new ApiException('request_changed');
      }
      const bookings = await this.bookings.listForRequest(request._id, session);
      for (const booking of bookings) {
        if (!isOpen(booking)) continue;
        booking.status = 'cancelled';
        await booking.save({ session });
      }
      request.offersExpireAt = undefined;
      await this.workflow.moveTo(
        change,
        requestStatusFrom(bookings.map((b) => b.status)) ?? 'cancelled',
        actorUserId,
        reason,
      );
      return change;
    });
  }

  /** The place must agree to a time on the new day before it is confirmed again. */
  async reschedule(
    userId: Types.ObjectId,
    code: string,
    date: string,
  ): Promise<void> {
    await this.change({ code, userId }, userId, (booking) => {
      requireBooking(booking, 'awaiting', 'confirmed');
      booking.status = 'awaiting';
      booking.requestedDate = date;
      booking.proposedSlotAt = undefined;
      booking.askedAt = new Date();
      return { reason: `${code}: patient asked for a new day` };
    });
    await this.tellPlace(code);
  }

  /** The place already agreed to the time it offered, so this confirms it. */
  async acceptTime(
    userId: Types.ObjectId,
    code: string,
    slotAt: Date,
  ): Promise<void> {
    await this.change({ code, userId }, userId, (booking) => {
      if (
        booking.status === 'confirmed' &&
        isSame(booking.visit.slotAt, slotAt)
      ) {
        return {};
      }
      requireBooking(booking, 'awaiting');
      if (!isSame(booking.proposedSlotAt, slotAt) || +slotAt <= Date.now()) {
        throw new ApiException('request_changed');
      }
      confirmAt(booking, slotAt);
      return { reason: `${code}: patient accepted the new time` };
    });
  }

  async giveFeedback(
    userId: Types.ObjectId,
    code: string,
    { visited, priceMatched }: BookingFeedback,
  ): Promise<void> {
    await this.change({ code, userId }, userId, (booking) => {
      if (!canGiveFeedback(booking)) throw new ApiException('request_changed');
      booking.feedback = { visited, priceMatched, at: new Date() };
      return {};
    });
  }

  async review(
    userId: Types.ObjectId,
    code: string,
    { rating, comment }: Review,
  ): Promise<void> {
    await this.change({ code, userId }, userId, (booking) => {
      requireBooking(booking, 'completed');
      if (booking.review) throw new ApiException('request_changed');
      booking.review = { rating, comment, at: new Date() };
      return {};
    });
  }

  /** The place agreed to the items, the price and this time. */
  async confirm({ actor, code }: StaffAction, slot: Slot): Promise<void> {
    const slotAt = new Date(slot.slotAt);
    const change = await this.changeAsStaff(actor, code, (booking) => {
      requireBooking(booking, 'awaiting');
      const agreed = booking.requestedDate
        ? cairoDate(slotAt) === booking.requestedDate
        : isSame(booking.visit.slotAt, slotAt);
      if (!agreed || +slotAt <= Date.now()) {
        throw new ApiException('slot_invalid');
      }
      requireSafetyReview(booking, actor, slot);
      confirmAt(booking, slotAt);
      return { reason: `${code} confirmed` };
    });
    if (change.request.status === 'confirmed') {
      await this.patientNotifier.notify(change.request, 'confirmed');
    }
  }

  /** Same items and price at another time. The patient decides. */
  async propose({ actor, code }: StaffAction, slot: Slot): Promise<void> {
    const slotAt = new Date(slot.slotAt);
    if (!isBookableDate(cairoDate(slotAt)) || +slotAt <= Date.now()) {
      throw new ApiException('slot_invalid');
    }
    const { request } = await this.changeAsStaff(actor, code, (booking) => {
      requireBooking(booking, 'awaiting');
      // The patient's yes confirms it, so the place reads the answers now.
      requireSafetyReview(booking, actor, slot);
      booking.proposedSlotAt = slotAt;
      return { reason: `${code}: another time offered` };
    });
    await this.patientNotifier.notify(request, 'new_time');
  }

  /** The request goes back to operations. Other places keep their visits. */
  async decline({ actor, code }: StaffAction, reason: string): Promise<void> {
    const { request } = await this.changeAsStaff(actor, code, (booking) => {
      requireBooking(booking, 'awaiting', 'confirmed');
      booking.status = 'declined';
      booking.proposedSlotAt = undefined;
      return {
        reason: `${code} declined: ${reason}`,
        backToOperations: true,
      };
    });
    await this.patientNotifier.notify(request, 'declined');
  }

  async arrive({ actor, code }: StaffAction): Promise<void> {
    await this.changeAsStaff(actor, code, (booking) => {
      requireVisitDay(booking);
      booking.arrivedAt ??= new Date();
      return { reason: `${code} arrived` };
    });
  }

  async finish(
    { actor, code }: StaffAction,
    outcome: 'completed' | 'no_show',
  ): Promise<void> {
    await this.changeAsStaff(actor, code, (booking) => {
      requireVisitDay(booking);
      booking.status = outcome;
      return { reason: `${code} ${outcome}` };
    });
  }

  /** Operations may act for any place. A place acts for its own branches. */
  private changeAsStaff(
    actor: UserDocument,
    code: string,
    work: (booking: BookingDocument) => VisitChange,
  ): Promise<RequestChange> {
    const branchIds = actor.roles.includes('provider')
      ? actor.branchIds
      : undefined;
    return this.change({ code, branchIds }, actor._id, work);
  }

  private async tellPlace(code: string): Promise<void> {
    const booking = await this.bookings.find({ code });
    if (booking) await this.placeNotifier.newRequest(booking.visit.branchId);
  }

  /** Changes one visit, then brings the request's own status in line with it. */
  private async change(
    filter: BookingFilter,
    actorUserId: Types.ObjectId,
    work: (booking: BookingDocument) => VisitChange,
  ): Promise<RequestChange> {
    const found = await this.bookings.find(filter);
    if (!found) throw new ApiException('booking_not_found');
    return this.workflow.change({ _id: found.requestId }, async (change) => {
      const { request, session } = change;
      // Read again inside the transaction, where nobody else can change it.
      const bookings = await this.bookings.listForRequest(request._id, session);
      const booking = bookings.find(({ code }) => code === filter.code)!;
      const { reason, backToOperations } = work(booking);
      await booking.save({ session });
      await this.commissions.follow(
        {
          _id: booking._id,
          code: booking.code,
          status: booking.status,
          createdAt: booking.createdAt,
          feedback: booking.feedback,
          branchId: booking.visit.branchId,
          amount: visitTotal(booking.visit),
        },
        session,
      );

      let { status } = request;
      if (backToOperations) {
        status = 'in_review';
        request.offersExpireAt = undefined;
      } else if (followsVisits.includes(status)) {
        status = requestStatusFrom(bookings.map((b) => b.status)) ?? status;
      }
      await this.workflow.moveTo(change, status, actorUserId, reason);
      return change;
    });
  }
}

interface VisitChange {
  reason?: string;
  backToOperations?: boolean;
}

/** In any other status, operations are still looking for another place. */
const followsVisits: RequestStatus[] = [
  'accepted',
  'confirmed',
  'completed',
  'no_show',
];

function isOpen({ status }: BookingDocument): boolean {
  return status === 'awaiting' || status === 'confirmed';
}

function requireBooking(
  booking: BookingDocument,
  ...allowed: BookingStatus[]
): void {
  if (!allowed.includes(booking.status)) {
    throw new ApiException('request_changed');
  }
}

function isSame(a: Date | undefined, b: Date): boolean {
  return a?.getTime() === b.getTime();
}

/** A place cannot agree to a time before it reads answers that need it. */
function requireSafetyReview(
  { safety }: BookingDocument,
  actor: UserDocument,
  { safetyReviewed }: Slot,
): void {
  if (!safety || safety.reviewedAt || !needsReview(safety)) return;
  if (!safetyReviewed) throw new ApiException('safety_review_needed');
  safety.reviewedAt = new Date();
  safety.reviewedByUserId = actor._id;
}

function confirmAt(booking: BookingDocument, slotAt: Date): void {
  booking.visit.slotAt = slotAt;
  booking.requestedDate = undefined;
  booking.proposedSlotAt = undefined;
  booking.status = 'confirmed';
}

/** Reception can act on a confirmed visit from its day onwards. */
function requireVisitDay(booking: BookingDocument): void {
  requireBooking(booking, 'confirmed');
  if (cairoDate(booking.visit.slotAt) > cairoDate(new Date())) {
    throw new ApiException('too_early');
  }
}

/** From the day of the visit, and once. */
export function canGiveFeedback(booking: BookingDocument): boolean {
  return (
    !booking.feedback &&
    ['confirmed', 'completed', 'no_show'].includes(booking.status) &&
    cairoDate(booking.visit.slotAt) <= cairoDate(new Date())
  );
}
