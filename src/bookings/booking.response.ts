import {
  toVisitResponse,
  type VisitResponse,
} from '../visits/visit.response.js';
import type { BookingStatus } from './booking-status.js';
import type { BookingDocument } from './booking.schema.js';
import { canGiveFeedback } from './bookings.service.js';

export interface BookingResponse extends VisitResponse {
  code: string;
  status: BookingStatus;
  requestedDate: string | null;
  /** Another time the place offered, waiting for the patient's yes. */
  proposedSlotAt: string | null;
  canGiveFeedback: boolean;
  /** After the two questions, once the place marked the visit completed. */
  canReview: boolean;
  /** Only after the place confirmed. */
  contact: { phone: string; latitude: number; longitude: number } | null;
}

export function toBookingResponse(booking: BookingDocument): BookingResponse {
  const { phone, latitude, longitude } = booking.visit;
  return {
    ...toVisitResponse(booking.visit),
    code: booking.code,
    status: booking.status,
    requestedDate: booking.requestedDate ?? null,
    proposedSlotAt: booking.proposedSlotAt?.toISOString() ?? null,
    canGiveFeedback: canGiveFeedback(booking),
    canReview:
      booking.status === 'completed' &&
      Boolean(booking.feedback?.visited) &&
      !booking.review,
    contact:
      booking.status === 'confirmed' ? { phone, latitude, longitude } : null,
  };
}
