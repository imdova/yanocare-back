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
