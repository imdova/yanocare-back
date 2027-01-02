import type { VisitReview } from '../bookings/booking.schema.js';

/** The patient's own copy: what they wrote, and what was written about it. */
export function ownReview(review?: VisitReview): object | null {
  if (!review) return null;
  const { rating, comment, at, followUps = [] } = review;
  return {
    rating,
    comment,
    at,
    calls: followUps.map((call) => ({
      outcome: call.outcome,
      note: call.note ?? null,
      at: call.at,
    })),
  };
}
