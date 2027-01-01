import type { Appointment } from '../appointments/appointment.schema.js';
import type { Booking } from '../bookings/booking.schema.js';
import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';
import type { BoardView } from './visit-board.schemas.js';

const doneDays = 30;

/** The time of the visit sits at another path in each of the two. */
type SlotPath<T> = T extends Booking ? 'visit.slotAt' : 'slotAt';

/** Which visits belong to a view. Bookings and appointments share the rules. */
export function boardFilters<T extends Booking | Appointment>(
  slot: SlotPath<T>,
  now = new Date(),
): Record<BoardView, object> {
  const today = cairoDate(now);
  const from = cairoInstant(today, '00:00');
  const tomorrow = cairoInstant(addDays(today, 1), '00:00');
  return {
    place: { status: 'awaiting', proposedSlotAt: null },
    patient: { status: 'awaiting', proposedSlotAt: { $ne: null } },
    today: {
      $or: [
        {
          status: { $in: ['confirmed', 'completed', 'no_show'] },
          [slot]: { $gte: from, $lt: tomorrow },
        },
        // Nobody said how an earlier visit went, so it is still open.
        { status: 'confirmed', [slot]: { $lt: from } },
      ],
    },
    upcoming: { status: 'confirmed', [slot]: { $gte: tomorrow } },
    done: {
      status: { $in: ['completed', 'no_show', 'declined', 'cancelled'] },
      updatedAt: { $gte: cairoInstant(addDays(today, -doneDays), '00:00') },
    },
  };
}
