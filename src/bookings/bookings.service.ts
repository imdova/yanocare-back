import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { LabScanRequestsService } from '../lab-scan-requests/lab-scan-requests.service.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import {
  RequestWorkflow,
  type RequestChange,
} from '../lab-scan-requests/request-workflow.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import { cairoDate } from '../shared/cairo-date.js';
import { requestStatusFrom, type BookingStatus } from './booking-status.js';
import type { BookingDocument } from './booking.schema.js';
import { BookingsRepository } from './bookings.repository.js';
import type { BookingFeedback } from './bookings.schemas.js';

@Injectable()
export class BookingsService {
  constructor(
    private readonly bookings: BookingsRepository,
    private readonly requests: LabScanRequestsService,
    private readonly workflow: RequestWorkflow,
    private readonly notifier: PatientNotifier,
  ) {}

  async list(
    userId: Types.ObjectId,
    reference: string,
  ): Promise<BookingDocument[]> {
    const request = await this.requests.get(userId, reference);
    return this.bookings.listForRequest(request._id);
  }

  /** Cancels what has not happened yet. Visits already made stay as they are. */
  async cancelRequest(
    userId: Types.ObjectId,
    reference: string,
  ): Promise<void> {
    await this.workflow.change({ userId, reference }, async (change) => {
      const { request, session } = change;
      if (request.status === 'cancelled') return;
      if (request.status === 'completed' || request.status === 'no_show') {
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
        userId,
        'patient cancelled',
      );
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
      return { reason: `${code}: patient asked for a new day` };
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

  /** The place agreed to the items, the price and this time. */
  async confirm(
    actorUserId: Types.ObjectId,
    code: string,
    slotAt: Date,
  ): Promise<void> {
    const change = await this.change({ code }, actorUserId, (booking) => {
      requireBooking(booking, 'awaiting');
      const agreed = booking.requestedDate
        ? cairoDate(slotAt) === booking.requestedDate
        : +slotAt === +booking.visit.slotAt;
      if (!agreed || +slotAt <= Date.now()) {
        throw new ApiException('slot_invalid');
      }
      booking.visit.slotAt = slotAt;
      booking.requestedDate = undefined;
      booking.status = 'confirmed';
      return { reason: `${code} confirmed` };
    });
    if (change.request.status === 'confirmed') {
      await this.notifier.notify(change.request, 'confirmed');
    }
  }

  /** The request goes back to operations. Other places keep their visits. */
  async decline(
    actorUserId: Types.ObjectId,
    code: string,
    reason: string,
  ): Promise<void> {
    const { request } = await this.change({ code }, actorUserId, (booking) => {
      requireBooking(booking, 'awaiting', 'confirmed');
      booking.status = 'declined';
      return { reason: `${code} declined: ${reason}`, backToOperations: true };
    });
    await this.notifier.notify(request, 'declined');
  }

  async finish(
    actorUserId: Types.ObjectId,
    code: string,
    outcome: 'completed' | 'no_show',
  ): Promise<void> {
    await this.change({ code }, actorUserId, (booking) => {
      requireBooking(booking, 'confirmed');
      if (cairoDate(booking.visit.slotAt) > cairoDate(new Date())) {
        throw new ApiException('request_changed');
      }
      booking.status = outcome;
      return { reason: `${code} ${outcome}` };
    });
  }

  /** Changes one visit, then brings the request's own status in line with it. */
  private async change(
    filter: { code: string; userId?: Types.ObjectId },
    actorUserId: Types.ObjectId,
    work: (booking: BookingDocument) => VisitChange,
  ): Promise<RequestChange> {
    const found = await this.bookings.findByCode(filter.code, filter.userId);
    if (!found) throw new ApiException('booking_not_found');
    return this.workflow.change({ _id: found.requestId }, async (change) => {
      const { request, session } = change;
      // Read again inside the transaction, where nobody else can change it.
      const bookings = await this.bookings.listForRequest(request._id, session);
      const booking = bookings.find(({ code }) => code === filter.code)!;
      const { reason, backToOperations } = work(booking);
      await booking.save({ session });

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

/** From the day of the visit, and once. */
export function canGiveFeedback(booking: BookingDocument): boolean {
  return (
    !booking.feedback &&
    ['confirmed', 'completed', 'no_show'].includes(booking.status) &&
    cairoDate(booking.visit.slotAt) <= cairoDate(new Date())
  );
}
