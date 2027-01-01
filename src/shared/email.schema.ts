import { z } from 'zod';

/** One way to write each address, so a capital letter never makes a second account. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(200));
