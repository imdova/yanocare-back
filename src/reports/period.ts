import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';

export const periodDays = [7, 30, 90] as const;
export type PeriodDays = (typeof periodDays)[number];

/** How many days one bar of the chart covers, so a phone can show them all. */
const daysPerBar: Record<PeriodDays, number> = { 7: 1, 30: 5, 90: 10 };

export interface Span {
  from: Date;
  /** Not in the span. */
  until: Date;
}

export interface Period extends Span {
  /** As long as this one, and right before it. */
  previous: Span;
  /** First and last day of every bar, YYYY-MM-DD. */
  bars: (Span & { first: string; last: string })[];
}

/** Whole days in Cairo. The last one is today. */
export function periodOf(days: PeriodDays, now = new Date()): Period {
  const end = addDays(cairoDate(now), 1);
  const start = addDays(end, -days);
  const span = (first: string, until: string): Span => ({
    from: cairoInstant(first, '00:00'),
    until: cairoInstant(until, '00:00'),
  });
  const size = daysPerBar[days];
  return {
    ...span(start, end),
    previous: span(addDays(start, -days), start),
    bars: Array.from({ length: days / size }, (_, index) => {
      const first = addDays(start, index * size);
      const until = addDays(first, size);
      return { ...span(first, until), first, last: addDays(until, -1) };
    }),
  };
}

export const isIn = ({ from, until }: Span, at: Date) =>
  at >= from && at < until;
