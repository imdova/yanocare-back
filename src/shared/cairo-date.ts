const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
const dayLength = 24 * 60 * 60 * 1000;
export const maxDaysAhead = 60;

/** YYYY-MM-DD by the calendar in Cairo. */
export function cairoDate(at: Date): string {
  return cairoDay.format(at);
}

/** Today and the next 60 days, by the calendar in Cairo. */
export function isBookableDate(date: string, now = new Date()): boolean {
  const first = cairoDate(now);
  const last = new Date(Date.parse(first) + maxDaysAhead * dayLength)
    .toISOString()
    .slice(0, 10);
  return date >= first && date <= last;
}

const cairoClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Africa/Cairo',
  dateStyle: 'short',
  timeStyle: 'medium',
});

/** The moment a clock in Cairo shows this date (YYYY-MM-DD) and time (HH:MM). */
export function cairoInstant(date: string, time: string): Date {
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  const shown = Date.parse(
    `${cairoClock.format(new Date(asUtc)).replace(' ', 'T')}Z`,
  );
  return new Date(asUtc - (shown - asUtc));
}

/** The calendar day a number of days after YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * dayLength)
    .toISOString()
    .slice(0, 10);
}
