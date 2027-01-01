import type { RequestStatus } from '../lab-scan-requests/request-status.js';

export const bookingStatuses = [
  'awaiting',
  'confirmed',
  'completed',
  'no_show',
  'declined',
  'cancelled',
] as const;
export type BookingStatus = (typeof bookingStatuses)[number];

/** The place still holds, or has done, the visit. */
export const activeStatuses: BookingStatus[] = [
  'awaiting',
  'confirmed',
  'completed',
  'no_show',
];

const requestStatusOf: [BookingStatus, RequestStatus][] = [
  ['awaiting', 'accepted'],
  ['confirmed', 'confirmed'],
  ['no_show', 'no_show'],
  ['completed', 'completed'],
];

/** A split request shows its least advanced visit. Null when none is left. */
export function requestStatusFrom(
  bookings: BookingStatus[],
): RequestStatus | null {
  const found = requestStatusOf.find(([status]) => bookings.includes(status));
  return found?.[1] ?? null;
}
