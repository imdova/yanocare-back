import { z } from 'zod';
import { mobileSchema } from '../shared/mobile.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import { placeTypes } from './enquiry.schema.js';

/** Change this together with the consent sentence shown on the website. */
export const enquiryConsentVersion = 'enquiry-2027-01';

const person = {
  name: z.string().trim().min(2).max(80),
  mobile: mobileSchema,
  consent: z.literal(true),
};
const message = z.string().trim().max(1000);

export const createEnquirySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('contact'),
    ...person,
    message: message.min(5),
  }),
  z.strictObject({
    kind: z.literal('partner'),
    ...person,
    message: message.default(''),
    placeName: z.string().trim().min(2).max(120),
    placeType: z.enum(placeTypes),
    area: slugSchema,
  }),
]);
export type CreateEnquiry = z.infer<typeof createEnquirySchema>;

export const enquiryListSchema = z.enum(['open', 'answered']).default('open');
export type EnquiryList = z.infer<typeof enquiryListSchema>;
