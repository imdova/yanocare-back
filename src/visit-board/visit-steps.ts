import type { Types } from 'mongoose';
import type { AppointmentEvent } from '../appointments/appointment.schema.js';
import type { Booking } from '../bookings/booking.schema.js';
import type { StatusEvent } from '../lab-scan-requests/status-event.schema.js';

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

/** The words that the two booking services save with each change. */
const byReason: Record<string, StepKind> = {
  'another time offered': 'proposed',
  'patient accepted the new time': 'accepted_time',
  'patient asked for a new day': 'new_day',
  'patient chose another time': 'new_day',
  'patient cancelled': 'cancelled',
  arrived: 'arrived',
  confirmed: 'confirmed',
  completed: 'completed',
  no_show: 'no_show',
};

/** One request can have several bookings, so each reason starts with its code. */
export function bookingSteps(
  booking: Pick<Booking, 'code' | 'status' | 'createdAt' | 'userId'>,
  events: Pick<StatusEvent, 'reason' | 'at' | 'actorUserId'>[],
): VisitStep[] {
  const steps = events.flatMap<VisitStep>(
    ({ reason = '', at, actorUserId }) => {
      if (reason === 'patient cancelled') {
        return booking.status === 'cancelled'
          ? [{ kind: 'cancelled' as const, at, actorUserId, note: null }]
          : [];
      }
      if (!reason.startsWith(booking.code)) return [];
      const words = reason.slice(booking.code.length).replace(/^:?\s*/, '');
      if (words.startsWith('declined: ')) {
        const note = words.slice('declined: '.length);
        return [{ kind: 'declined' as const, at, actorUserId, note }];
      }
      const kind = byReason[words];
      return kind ? [{ kind, at, actorUserId, note: null }] : [];
    },
  );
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
    const known = reason ? byReason[reason] : undefined;
    const kind = known ?? (to === 'awaiting' ? 'booked' : to);
    const note = kind === 'declined' ? (reason ?? null) : null;
    return { kind, at, actorUserId, note };
  });
}
