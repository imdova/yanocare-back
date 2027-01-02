import { z } from 'zod';
import { reviewOutcomes } from '../bookings/booking.schema.js';

export const reviewKinds = ['lab', 'scan_centre', 'doctor'] as const;
export type ReviewKind = (typeof reviewKinds)[number];

export const listReviewsSchema = z.strictObject({
  /** weak - unhappy patients nobody has settled it with, oldest first. */
  view: z.enum(['weak', 'all']).default('weak'),
  kind: z.enum(reviewKinds).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  /** The id of a branch, or the slug of a doctor. */
  place: z
    .string()
    .regex(/^[a-z0-9-]{1,100}$/)
    .optional(),
  commented: z.literal('yes').optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type ListReviews = z.infer<typeof listReviewsSchema>;

export const followReviewSchema = z.strictObject({
  outcome: z.enum(reviewOutcomes),
  note: z.string().trim().min(2).max(300).optional(),
});
export type FollowReview = z.infer<typeof followReviewSchema>;
