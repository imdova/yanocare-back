import { z } from 'zod';

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const visitDetailsSchema = z.strictObject({
  hours: z
    .strictObject({
      opensAt: clock,
      closesAt: clock,
      closedDays: z.array(z.int().min(0).max(6)).max(6),
    })
    .refine((hours) => hours.opensAt < hours.closesAt, { path: ['closesAt'] }),
  /** Whole piastres. `null` means the branch does not visit homes. */
  homeCollectionFee: z.int().min(0).max(100_000_000).nullable(),
});
export type VisitDetails = z.infer<typeof visitDetailsSchema>;
