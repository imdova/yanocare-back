import { z } from 'zod';
import { isBookableDate } from '../shared/cairo-date.js';

export const bookingCodeSchema = z.string().regex(/^\d{6}-[A-Z]$/);

export const rescheduleSchema = z.strictObject({
  date: z.iso.date().refine((date) => isBookableDate(date)),
});
export type Reschedule = z.infer<typeof rescheduleSchema>;

export const bookingFeedbackSchema = z
  .strictObject({ visited: z.boolean(), priceMatched: z.boolean().optional() })
  .refine(
    ({ visited, priceMatched }) => visited === (priceMatched !== undefined),
    {
      path: ['priceMatched'],
    },
  );
export type BookingFeedback = z.infer<typeof bookingFeedbackSchema>;
