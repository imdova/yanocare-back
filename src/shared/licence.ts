import { cairoDate } from './cairo-date.js';

export interface Licence {
  number?: string;
  /** YYYY-MM-DD. */
  endsOn?: string;
  hasPaper: boolean;
}

/** The number, a photo of it, and a date that has not passed. */
export const isLicenceValid = (
  { number, endsOn = '', hasPaper }: Licence,
  today = cairoDate(new Date()),
): boolean => Boolean(number) && hasPaper && endsOn >= today;
