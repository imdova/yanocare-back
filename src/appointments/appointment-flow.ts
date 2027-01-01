import type { Types } from 'mongoose';
import type { BookingStatus } from '../bookings/booking-status.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { cairoDate } from '../shared/cairo-date.js';
import type { AppointmentDocument } from './appointment.schema.js';

/** In these the time belongs to the patient. */
const holding: BookingStatus[] = [
  'awaiting',
  'confirmed',
  'completed',
  'no_show',
];

export function requireStatus(
  { status }: Pick<AppointmentDocument, 'status'>,
  ...allowed: BookingStatus[]
): void {
  if (!allowed.includes(status)) throw new ApiException('request_changed');
}

/** The only way the status of an appointment changes. */
export function moveTo(
  appointment: AppointmentDocument,
  to: BookingStatus,
  actorUserId: Types.ObjectId,
  reason?: string,
): void {
  appointment.status = to;
  appointment.holdsSlot = holding.includes(to);
  appointment.events.push({ to, actorUserId, reason, at: new Date() });
}

const hasComeBy = ({ slotAt }: Pick<AppointmentDocument, 'slotAt'>) =>
  cairoDate(slotAt) <= cairoDate(new Date());

/** Reception can act on a confirmed appointment from its day onwards. */
export function requireItsDay(appointment: AppointmentDocument): void {
  requireStatus(appointment, 'confirmed');
  if (!hasComeBy(appointment)) throw new ApiException('too_early');
}

/** From the time of the appointment, and once. */
export function canGiveFeedback(appointment: AppointmentDocument): boolean {
  return (
    !appointment.feedback &&
    ['confirmed', 'completed', 'no_show'].includes(appointment.status) &&
    +appointment.slotAt <= Date.now()
  );
}
