import type { Appointment } from '../appointments/appointment.schema.js';
import type { BookingStatus } from '../bookings/booking-status.js';
import type { Booking } from '../bookings/booking.schema.js';
import type { VisitType } from '../doctors/specialties.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { Branch } from '../providers/branch.schema.js';
import type { Provider } from '../providers/provider.schema.js';
import { visitTotal } from '../visits/visit-total.js';

export type WithDates<T> = T & { createdAt: Date; updatedAt: Date };

/** One visit as the team sees it, whether to a lab, a scan centre or a doctor. */
export interface BoardVisit {
  code: string;
  kind: 'lab' | 'scan_centre' | 'doctor';
  status: BookingStatus;
  /** The place, or the clinic of the doctor. */
  provider: LocalizedText | null;
  branch: LocalizedText | null;
  doctor: LocalizedText | null;
  visitType: VisitType | null;
  /** Calls the place. */
  phone: string | null;
  slotAt: string;
  /** YYYY-MM-DD. The patient asked for another day, and the place sets the hour. */
  requestedDate: string | null;
  proposedSlotAt: string | null;
  arrivedAt: string | null;
  /** Since when someone owes an answer, or when it last changed. */
  since: string;
  /** Whole piastres. */
  total: number;
}

const iso = (date?: Date | null) => date?.toISOString() ?? null;

export function fromBooking(booking: WithDates<Booking>): BoardVisit {
  const { visit } = booking;
  return {
    code: booking.code,
    kind: visit.providerType === 'lab' ? 'lab' : 'scan_centre',
    status: booking.status,
    provider: { ar: visit.providerAr, en: visit.providerEn },
    branch: { ar: visit.branchAr, en: visit.branchEn },
    doctor: null,
    visitType: null,
    phone: visit.phone,
    slotAt: visit.slotAt.toISOString(),
    requestedDate: booking.requestedDate ?? null,
    proposedSlotAt: iso(booking.proposedSlotAt),
    arrivedAt: iso(booking.arrivedAt),
    since: sinceOf(booking),
    total: visitTotal(visit),
  };
}

export function fromAppointment(
  row: WithDates<Appointment>,
  place?: { branch: Branch; provider?: Provider },
): BoardVisit {
  const { branch, provider } = place ?? {};
  return {
    code: row.code,
    kind: 'doctor',
    status: row.status,
    provider: provider ? { ar: provider.nameAr, en: provider.nameEn } : null,
    branch: branch ? { ar: branch.nameAr, en: branch.nameEn } : null,
    doctor: { ar: row.doctorAr, en: row.doctorEn },
    visitType: row.type,
    phone: branch?.phone ?? null,
    slotAt: row.slotAt.toISOString(),
    requestedDate: null,
    proposedSlotAt: iso(row.proposedSlotAt),
    arrivedAt: iso(row.arrivedAt),
    since: sinceOf(row),
    total: row.fee,
  };
}

/** The place owes an answer since it was asked. The patient, since the last change. */
function sinceOf(
  row: WithDates<Pick<Booking, 'status' | 'proposedSlotAt' | 'askedAt'>>,
): string {
  const isPlaceTurn = row.status === 'awaiting' && !row.proposedSlotAt;
  return (isPlaceTurn ? row.askedAt : row.updatedAt).toISOString();
}
