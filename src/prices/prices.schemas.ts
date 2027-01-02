import { z } from 'zod';
import { insurersSchema } from '../insurers/insurer-names.js';
import { slugSchema } from '../shared/slug.schema.js';

const note = z.string().trim().max(300);

/** Only the items that change. Piastres, and `null` for not offered. */
export const savePricesSchema = z.strictObject({
  prices: z
    .array(
      z.strictObject({
        slug: slugSchema,
        price: z.int().min(1).max(100_000_000).nullable(),
        exclusions: note,
        preparation: note,
      }),
    )
    .min(1)
    .max(1000)
    .refine(
      (prices) =>
        new Set(prices.map(({ slug }) => slug)).size === prices.length,
    ),
});
export type SavePrices = z.infer<typeof savePricesSchema>;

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
  insurers: insurersSchema,
});
export type VisitDetails = z.infer<typeof visitDetailsSchema>;
