import {
  toVisitResponse,
  type VisitResponse,
} from '../visits/visit.response.js';
import {
  toSafetyResponse,
  type SafetyResponse,
} from '../safety-questions/safety.response.js';
import type { BookingStatus } from './booking-status.js';
import type { BookingDocument } from './booking.schema.js';

export interface StaffBookingResponse extends VisitResponse {
  code: string;
  status: BookingStatus;
  askedAt: string;
  requestedDate: string | null;
  proposedSlotAt: string | null;
  arrivedAt: string | null;
  /** Under 18, and sent by the guardian. Says nothing about who it is. */
  isMinor: boolean;
  /** The place learns the name only after it confirms. */
  patientName: string | null;
  /** For a sample taken at home, after the place confirms. */
  homeVisit: { address: string; mobile: string } | null;
  feedback: { visited: boolean; priceMatched: boolean | null } | null;
  /** Null when the visit asked no safety questions. */
  safety: SafetyResponse | null;
}

/** What a place may learn about the patient once it confirms. */
export interface PatientDetails {
  name: string;
  mobile: string;
  homeAddress: string | null;
  isMinor: boolean;
}

export function toStaffBookingResponse(
  booking: BookingDocument,
  patient: PatientDetails | undefined,
): StaffBookingResponse {
  const { feedback } = booking;
  const known = ['confirmed', 'completed', 'no_show'].includes(booking.status)
    ? patient
    : undefined;
  const isAtHome = booking.visit.homeCollectionFee !== undefined;
  return {
    ...toVisitResponse(booking.visit),
    code: booking.code,
    status: booking.status,
    askedAt: booking.askedAt.toISOString(),
    requestedDate: booking.requestedDate ?? null,
    proposedSlotAt: booking.proposedSlotAt?.toISOString() ?? null,
    arrivedAt: booking.arrivedAt?.toISOString() ?? null,
    isMinor: patient?.isMinor ?? false,
    patientName: known?.name ?? null,
    homeVisit:
      isAtHome && known?.homeAddress
        ? { address: known.homeAddress, mobile: known.mobile }
        : null,
    safety: toSafetyResponse(booking.safety),
    feedback: feedback
      ? {
          visited: feedback.visited,
          priceMatched: feedback.priceMatched ?? null,
        }
      : null,
  };
}
