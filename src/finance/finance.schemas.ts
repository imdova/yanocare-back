import { z } from 'zod';
import { cairoDate } from '../shared/cairo-date.js';
import { paymentMethods } from './account-entry.schema.js';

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

const entry = {
  submissionId: z.uuid(),
  /** Whole piastres. */
  amount: z.int().min(1).max(10_000_000_000),
  /** Money that did not move yet is not written down. */
  day: z.iso.date().refine((day) => day <= cairoDate(new Date())),
};
export const addEntrySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('payment'),
    ...entry,
    method: z.enum(paymentMethods),
    reference: z.string().trim().min(2).max(80).optional(),
    note: z.string().trim().min(3).max(300).optional(),
  }),
  z.strictObject({
    kind: z.enum(['charge', 'credit']),
    ...entry,
    note: z.string().trim().min(3).max(300),
  }),
]);
export type AddEntry = z.infer<typeof addEntrySchema>;

export const voidEntrySchema = z.strictObject({
  reason: z.string().trim().min(3).max(300),
});
export type VoidEntry = z.infer<typeof voidEntrySchema>;
