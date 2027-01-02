import { z } from 'zod';
import { bodySides } from '../lab-scan-requests/lab-scan-request.schema.js';
import { safetyRepliesSchema } from '../safety-questions/safety-questions.schemas.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';

const note = z.string().trim().min(2).max(300);
const piastres = z.int().min(0).max(100_000_000);

const visitSchema = z.strictObject({
  branchId: objectIdSchema,
  slotAt: z.iso.datetime({ offset: true }),
  lines: z
    .array(
      z.strictObject({
        slug: slugSchema,
        side: z.enum(bodySides).optional(),
        /** Whole piastres. `null` means the branch does not offer it. */
        price: piastres.min(1).nullable(),
      }),
    )
    .min(1)
    .max(30),
  homeCollectionFee: piastres.optional(),
  exclusions: z.strictObject({ ar: note, en: note.optional() }).optional(),
  preparation: z.strictObject({ ar: note, en: note.optional() }).optional(),
});

export const sendOffersSchema = z.strictObject({
  expiresAt: z.iso.datetime({ offset: true }),
  offers: z
    .array(
      z.strictObject({
        distanceKm: z.number().min(0).max(200),
        visits: z.array(visitSchema).min(1).max(4),
      }),
    )
    .min(1)
    .max(3),
});
/** Nothing is sent when the offer asks no safety questions. */
export const acceptOfferSchema = z
  .strictObject({ safety: safetyRepliesSchema.optional() })
  .default({});
export type AcceptOffer = z.infer<typeof acceptOfferSchema>;

export type SendOffers = z.infer<typeof sendOffersSchema>;
export type OfferInput = SendOffers['offers'][number];
