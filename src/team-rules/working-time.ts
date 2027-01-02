import type { WorkingHours } from '../doctors/practice.schema.js';
import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';
import { unitOf, type DeadlineKind, type Limits } from './deadlines.js';

const hour = 60 * 60_000;
/** A team that is closed for longer than this has no working hours at all. */
const maxDays = 60;

export interface WorkingTime {
  /** Empty means that the team works all the time. */
  hours: Pick<WorkingHours, 'day' | 'from' | 'to'>[];
  /** YYYY-MM-DD */
  daysOff: string[];
}

interface Stretch {
  from: number;
  to: number;
}

/** When the team works, from this moment on. The first may have begun. */
function* stretchesFrom(
  at: number,
  { hours, daysOff }: WorkingTime,
): Generator<Stretch> {
  const today = cairoDate(new Date(at));
  for (let ahead = 0; ahead <= maxDays; ahead++) {
    const date = addDays(today, ahead);
    if (daysOff.includes(date)) continue;
    const weekday = new Date(date).getUTCDay();
    const stretches = hours
      .filter(({ day }) => day === weekday)
      .map(({ from, to }) => ({
        from: +cairoInstant(date, from),
        to: +cairoInstant(date, to),
      }))
      .sort((a, b) => a.from - b.from);
    for (const { from, to } of stretches) {
      if (to > at) yield { from: Math.max(from, at), to };
    }
  }
}

/**
 * When it becomes late. Hours count only while the team works. Days are days of
 * the calendar, and one that ends while the team is closed waits for the opening.
 */
export function deadlineOf(
  kind: DeadlineKind,
  since: Date,
  limits: Limits,
  time: WorkingTime,
): Date {
  const isInDays = unitOf(kind) === 'days';
  const length = limits[kind] * (isInDays ? 24 * hour : hour);
  const plain = +since + length;
  if (time.hours.length === 0) return new Date(plain);
  if (isInDays) {
    const [next] = stretchesFrom(plain, time);
    return new Date(next?.from ?? plain);
  }
  let left = length;
  for (const { from, to } of stretchesFrom(+since, time)) {
    if (left <= to - from) return new Date(from + left);
    left -= to - from;
  }
  return new Date(plain);
}
