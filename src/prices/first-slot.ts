import type { OpeningHours } from '../providers/branch.schema.js';
import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';

const minute = 60_000;
/** The place needs time to agree, and the patient to get there. */
const notice = 3 * 60 * minute;
const step = 30 * minute;
const searchDays = 14;

/**
 * The first time a branch can take the patient, from the day asked for. The
 * place still has to agree to it. Null when it is closed that whole time.
 */
export function firstSlot(
  hours: OpeningHours,
  preferredDate: string | undefined,
  now = new Date(),
): Date | null {
  const earliest = Math.ceil((now.getTime() + notice) / step) * step;
  const today = cairoDate(now);
  const start = preferredDate && preferredDate > today ? preferredDate : today;
  for (let ahead = 0; ahead < searchDays; ahead++) {
    const date = addDays(start, ahead);
    if (hours.closedDays.includes(new Date(date).getUTCDay())) continue;
    const slot = Math.max(+cairoInstant(date, hours.opensAt), earliest);
    // The last visit starts half an hour before closing.
    if (slot <= +cairoInstant(date, hours.closesAt) - step) {
      return new Date(slot);
    }
  }
  return null;
}
