import { z } from 'zod';
import { slugSchema } from '../shared/slug.schema.js';
import { bodySides } from './lab-scan-request.schema.js';
import { isBookableDate } from './preferred-date.js';

/** Change these together with the sentences shown on the website. */
export const healthConsentVersions = {
  self: 'health-2027-01',
  family: 'health-family-2027-01',
};
export const termsVersion = 'terms-2027-01';

const itemSchema = z.strictObject({
  slug: slugSchema,
  side: z.enum(bodySides).optional(),
});

const requestSchema = z.strictObject({
  submissionId: z.uuid(),
  items: z
    .array(itemSchema)
    .max(30)
    .refine(
      (items) =>
        new Set(items.map((i) => i.slug + i.side)).size === items.length,
      'Repeated item',
    ),
  area: slugSchema,
  preferredDate: z.iso
    .date()
    .refine((d) => isBookableDate(d))
    .optional(),
  homeCollection: z.boolean().default(false),
  patient: z.strictObject({
    relation: z.enum(['self', 'family']),
    name: z.string().trim().min(2).max(80),
  }),
  locale: z.enum(['ar', 'en']).default('ar'),
  healthConsent: z.literal(true),
  termsConsent: z.literal(true),
});
export type CreateLabScanRequest = z.infer<typeof requestSchema>;

/** The form travels as JSON text beside the photos. */
export const createLabScanRequestSchema = z
  .string()
  .max(20_000)
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: 'custom', message: 'Invalid JSON' });
      return z.NEVER;
    }
  })
  .pipe(requestSchema);

export const referenceSchema = z.string().regex(/^YC-\d{6}$/);
