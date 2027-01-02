import type { BookingStatus } from '../bookings/booking-status.js';
import type { VisitType } from '../doctors/specialties.js';
import type { FullPractice } from '../doctors/doctors.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { canGiveFeedback } from './appointment-flow.js';
import type { AppointmentDocument } from './appointment.schema.js';

interface AppointmentFacts {
  code: string;
  type: VisitType;
  status: BookingStatus;
  doctor: LocalizedText;
  provider: LocalizedText | null;
  branch: LocalizedText | null;
  /** Whole piastres. */
  fee: number;
  slotAt: string;
  proposedSlotAt: string | null;
}

export interface AppointmentResponse extends AppointmentFacts {
  practiceId: string;
  doctorSlug: string;
  address: LocalizedText | null;
  homeAddress: string | null;
  canGiveFeedback: boolean;
  canReview: boolean;
  /** Only after the clinic agreed. */
  contact: { phone: string; latitude: number; longitude: number } | null;
}

export interface ClinicAppointmentResponse extends AppointmentFacts {
  askedAt: string;
  arrivedAt: string | null;
  /** Under 18, and booked by the guardian. Says nothing about who it is. */
  isMinor: boolean;
  /** The clinic learns who it is only after it agrees. */
  patient: {
    name: string;
    mobile: string;
    homeAddress: string | null;
    reason: string | null;
  } | null;
}

function toFacts(
  row: AppointmentDocument,
  place: FullPractice | undefined,
): AppointmentFacts {
  return {
    code: row.code,
    type: row.type,
    status: row.status,
    doctor: { ar: row.doctorAr, en: row.doctorEn },
    provider: place
      ? { ar: place.provider.nameAr, en: place.provider.nameEn }
      : null,
    branch: place ? { ar: place.branch.nameAr, en: place.branch.nameEn } : null,
    fee: row.fee,
    slotAt: row.slotAt.toISOString(),
    proposedSlotAt: row.proposedSlotAt?.toISOString() ?? null,
  };
}

export function toAppointmentResponse(
  row: AppointmentDocument,
  place: FullPractice | undefined,
): AppointmentResponse {
  const branch = place?.branch;
  return {
    ...toFacts(row, place),
    practiceId: row.practiceId.toString(),
    doctorSlug: row.doctorSlug,
    address: branch ? { ar: branch.addressAr, en: branch.addressEn } : null,
    homeAddress: row.homeAddress ?? null,
    canGiveFeedback: canGiveFeedback(row),
    canReview:
      row.status === 'completed' &&
      Boolean(row.feedback?.visited) &&
      !row.review,
    contact:
      branch && row.status === 'confirmed'
        ? {
            phone: branch.phone,
            latitude: branch.latitude,
            longitude: branch.longitude,
          }
        : null,
  };
}

export function toClinicResponse(
  row: AppointmentDocument,
  place: FullPractice | undefined,
  { isMinor, ...who }: { name: string; mobile: string; isMinor: boolean },
): ClinicAppointmentResponse {
  const isKnown = ['confirmed', 'completed', 'no_show'].includes(row.status);
  return {
    ...toFacts(row, place),
    askedAt: row.askedAt.toISOString(),
    arrivedAt: row.arrivedAt?.toISOString() ?? null,
    isMinor,
    patient: isKnown
      ? {
          ...who,
          homeAddress: row.homeAddress ?? null,
          reason: row.reason ?? null,
        }
      : null,
  };
}
