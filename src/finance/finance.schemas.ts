import { z } from 'zod';

export const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);

export const setRateSchema = z.strictObject({
  /** In hundredths of a percent, so 10% is 1000. */
  rate: z.int().min(0).max(5000),
});
export type SetRate = z.infer<typeof setRateSchema>;

export const resolveDisputeSchema = z.strictObject({
  /** What the patient paid, in whole piastres. `null` means no commission. */
  paidAmount: z.int().min(1).max(100_000_000).nullable(),
  note: z.string().trim().min(3).max(300),
});
export type ResolveDispute = z.infer<typeof resolveDisputeSchema>;

export const disputeListSchema = z.enum(['open', 'resolved']).default('open');
export type DisputeList = z.infer<typeof disputeListSchema>;
