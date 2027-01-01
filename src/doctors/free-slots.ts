import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';
import type { Practice } from './practice.schema.js';

const minute = 60_000;
/** The clinic needs a moment to see the request. */
const notice = 60 * minute;

export interface FreeDay {
  /** YYYY-MM-DD */
  date: string;
  times: Date[];
}

type Schedule = Pick<Practice, 'hours' | 'minutesPerVisit' | 'daysOff'>;

/** Times nobody took, day by day. Days with nothing free come back empty. */
export function freeDays(
  { hours, minutesPerVisit, daysOff }: Schedule,
  taken: Set<number>,
  from: string,
  days: number,
  now = new Date(),
): FreeDay[] {
  const length = minutesPerVisit * minute;
  return Array.from({ length: days }, (_, ahead) => {
    const date = addDays(from, ahead);
    if (daysOff.includes(date)) return { date, times: [] };
    const weekday = new Date(date).getUTCDay();
    const times = hours
      .filter(({ day }) => day === weekday)
      .flatMap((work) => {
        const end = +cairoInstant(date, work.to);
        const found: number[] = [];
        for (
          let at = +cairoInstant(date, work.from);
          at + length <= end;
          at += length
        ) {
          found.push(at);
        }
        return found;
      })
      .filter((at) => at >= now.getTime() + notice && !taken.has(at))
      .sort((a, b) => a - b);
    return { date, times: [...new Set(times)].map((at) => new Date(at)) };
  });
}

/** True when the doctor works then and nobody took it. */
export function isFree(
  schedule: Schedule,
  taken: Set<number>,
  slotAt: Date,
): boolean {
  const [day] = freeDays(schedule, taken, cairoDate(slotAt), 1);
  return day.times.some((time) => time.getTime() === slotAt.getTime());
}
