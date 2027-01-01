import { z } from 'zod';
import { slugSchema } from '../care-services/care-services.schemas.js';
import { normalizeEgyptianMobile } from './egyptian-mobile.js';

/** Change this together with the consent sentence shown on the website. */
export const contactConsentVersion = 'contact-2027-01';

const mobileSchema = z
  .string()
  .max(25)
  .transform((value, context) => {
    const mobile = normalizeEgyptianMobile(value);
    if (mobile) return mobile;
    context.addIssue({ code: 'custom', message: 'Invalid mobile number' });
    return z.NEVER;
  });

export const createServiceInterestSchema = z.strictObject({
  service: slugSchema,
  area: slugSchema,
  name: z.string().trim().min(2).max(80),
  mobile: mobileSchema,
  locale: z.enum(['ar', 'en']).default('ar'),
  consent: z.literal(true),
});
export type CreateServiceInterest = z.infer<typeof createServiceInterestSchema>;
