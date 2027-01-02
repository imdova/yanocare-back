import { z } from 'zod';
import { isBookableDate } from '../shared/cairo-date.js';

export const bookingCodeSchema = z.string().regex(/^\d{6}-[A-Z]$/);

export const rescheduleSchema = z.strictObject({
  date: z.iso.date().refine((date) => isBookableDate(date)),
});
export type Reschedule = z.infer<typeof rescheduleSchema>;

export const slotSchema = z.strictObject({
  slotAt: z.iso.datetime({ offset: true }),
  /** The place read the answers about safety. */
  safetyReviewed: z.boolean().default(false),
});
export type Slot = z.infer<typeof slotSchema>;

export const declineSchema = z.strictObject({
  reason: z.string().trim().min(3).max(200),
});
export type Decline = z.infer<typeof declineSchema>;

export const placeTabs = ['new', 'confirmed', 'done'] as const;
export const placeTabSchema = z.enum(placeTabs).default('new');
export type PlaceTab = (typeof placeTabs)[number];

export const bookingFeedbackSchema = z
  .strictObject({ visited: z.boolean(), priceMatched: z.boolean().optional() })
  .refine(
    ({ visited, priceMatched }) => visited === (priceMatched !== undefined),
    {
      path: ['priceMatched'],
    },
  );
export const reviewSchema = z.strictObject({
  rating: z.int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
});
export type Review = z.infer<typeof reviewSchema>;

export type BookingFeedback = z.infer<typeof bookingFeedbackSchema>;
