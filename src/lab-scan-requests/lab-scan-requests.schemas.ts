import { z } from 'zod';
import { jsonForm } from '../shared/json-form.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import { itemKey } from './item-key.js';
import { bodySides, contrastChoices } from './lab-scan-request.schema.js';
import { isBookableDate } from '../shared/cairo-date.js';
import { clarificationAnswers } from './clarification.schema.js';
import { patientSchema } from '../shared/patient.schema.js';

/** Change these together with the sentences shown on the website. */
export const healthConsentVersions = {
  self: 'health-2027-01',
  family: 'health-family-2027-01',
};
export const termsVersion = 'terms-2027-01';

const itemSchema = z.strictObject({
  slug: slugSchema,
  side: z.enum(bodySides).optional(),
  contrast: z.enum(contrastChoices).optional(),
});

export type ItemChoice = z.infer<typeof itemSchema>;

export const requestedItemsSchema = z
  .array(itemSchema)
  .max(30)
  .refine(
    (items) => new Set(items.map(itemKey)).size === items.length,
    'Repeated item',
  );

export const answerSchema = z.strictObject({
  answer: z.enum(clarificationAnswers),
});
export type Answer = z.infer<typeof answerSchema>;

const requestSchema = z
  .strictObject({
    submissionId: z.uuid(),
    items: requestedItemsSchema,
    area: slugSchema,
    /** The page of a place where the patient started. */
    place: objectIdSchema.optional(),
    preferredDate: z.iso
      .date()
      .refine((d) => isBookableDate(d))
      .optional(),
    homeCollection: z.boolean().default(false),
    /** Needed when the sample is taken at home. */
    homeAddress: z.string().trim().min(10).max(300).optional(),
    patient: patientSchema,
    locale: z.enum(['ar', 'en']).default('ar'),
    /** From the address of the advert, such as "facebook / january". */
    campaign: z
      .string()
      .regex(/^[\p{L}\p{N} ._/-]{1,120}$/u)
      .optional(),
    healthConsent: z.literal(true),
    termsConsent: z.literal(true),
  })
  .refine(({ homeCollection, homeAddress }) => !homeCollection || homeAddress, {
    path: ['homeAddress'],
  });
export type CreateLabScanRequest = z.infer<typeof requestSchema>;

export const createLabScanRequestSchema = jsonForm(requestSchema);

export const referenceSchema = z.string().regex(/^YC-\d{6}$/);
