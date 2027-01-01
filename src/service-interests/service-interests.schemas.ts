import { z } from 'zod';
import { mobileSchema } from '../shared/mobile.schema.js';
import { slugSchema } from '../shared/slug.schema.js';

/** Change this together with the consent sentence shown on the website. */
export const contactConsentVersion = 'contact-2027-01';

export const createServiceInterestSchema = z.strictObject({
  service: slugSchema,
  area: slugSchema,
  name: z.string().trim().min(2).max(80),
  mobile: mobileSchema,
  locale: z.enum(['ar', 'en']).default('ar'),
  consent: z.literal(true),
});
export type CreateServiceInterest = z.infer<typeof createServiceInterestSchema>;
