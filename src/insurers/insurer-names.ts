import { z } from 'zod';
import { normalizeSearchText } from '../catalogue/search-text.js';

/** Different spellings of one company are the same name. */
export const isSameInsurer = (a: string, b: string): boolean =>
  normalizeSearchText(a) === normalizeSearchText(b);

/** Each company once, as it was written first. */
export const eachInsurerOnce = (names: string[]): string[] =>
  names.filter(
    (name, index) =>
      names.findIndex((other) => isSameInsurer(other, name)) === index,
  );

/** The companies that a branch or a doctor accepts. */
export const insurersSchema = z
  .array(z.string().trim().min(2).max(60))
  .max(40)
  .transform(eachInsurerOnce);
