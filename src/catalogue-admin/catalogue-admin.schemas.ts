import { z } from 'zod';

/** As it was kept, so it is at most 40 letters. */
export const ignoreSearchSchema = z.strictObject({
  text: z.string().min(3).max(40),
});
