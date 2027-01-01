import { z } from 'zod';
import { mobileSchema } from '../shared/mobile.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import { interestStatuses } from './service-interest.schema.js';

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

const filters = {
  service: slugSchema.optional(),
  area: slugSchema.optional(),
  status: z.enum(interestStatuses).optional(),
};

/** In the body and not in the address, so a mobile never reaches a log. */
export const searchInterestsSchema = z.strictObject({
  ...filters,
  mobile: mobileSchema.optional(),
  page: z.int().min(1).max(1000).default(1),
});
export type SearchInterests = z.infer<typeof searchInterestsSchema>;

export const serviceFilterSchema = filters.service;
export const areaFilterSchema = filters.area;
export const statusFilterSchema = filters.status;
export type InterestFilters = Pick<
  SearchInterests,
  'service' | 'area' | 'status'
>;

export const followUpSchema = z
  .strictObject({
    status: z.enum(interestStatuses).optional(),
    note: z.string().trim().min(1).max(500).optional(),
  })
  .refine(({ status, note }) => status ?? note, { path: ['status'] });
export type FollowUpInput = z.infer<typeof followUpSchema>;

export const calledSchema = z.strictObject({
  ids: z.array(objectIdSchema).min(1).max(100),
});
export type CalledInput = z.infer<typeof calledSchema>;
