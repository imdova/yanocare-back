import type { Types } from 'mongoose';
import type { AppointmentEvent } from '../appointments/appointment.schema.js';
import type { Booking } from '../bookings/booking.schema.js';
import type { StatusEvent } from '../lab-scan-requests/status-event.schema.js';
import { kindOfReason, readVisitReason } from './visit-reason.js';

export type StepKind =
  | 'booked'
  | 'proposed'
  | 'accepted_time'
  | 'new_day'
  | 'confirmed'
  | 'declined'
  | 'arrived'
  | 'completed'
  | 'no_show'
  | 'cancelled';

export interface VisitStep {
  kind: StepKind;
  at: Date;
  actorUserId: Types.ObjectId;
  /** Why a place declined. */
  note: string | null;
}

/** One request can have several bookings, so each reason starts with its code. */
export function bookingSteps(
  booking: Pick<Booking, 'code' | 'status' | 'createdAt' | 'userId'>,
  events: Pick<StatusEvent, 'reason' | 'at' | 'actorUserId'>[],
): VisitStep[] {
  const steps = events.flatMap<VisitStep>(({ reason, at, actorUserId }) => {
    if (reason === 'patient cancelled' || reason === 'team closed') {
      return booking.status === 'cancelled'
        ? [{ kind: 'cancelled' as const, at, actorUserId, note: null }]
        : [];
    }
    const step = readVisitReason(reason);
    return step?.code === booking.code
      ? [{ kind: step.kind, at, actorUserId, note: step.note }]
      : [];
  });
  return [
    {
      kind: 'booked',
      at: booking.createdAt,
      actorUserId: booking.userId,
      note: null,
    },
    ...steps,
  ];
}

export function appointmentSteps(events: AppointmentEvent[]): VisitStep[] {
  return events.map(({ to, reason, at, actorUserId }) => {
    const known = reason ? kindOfReason[reason] : undefined;
    const kind = known ?? (to === 'awaiting' ? 'booked' : to);
    const note = kind === 'declined' ? (reason ?? null) : null;
    return { kind, at, actorUserId, note };
  });
}
