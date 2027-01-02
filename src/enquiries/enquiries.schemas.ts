import { z } from 'zod';
import { cairoDate, isBookableDate } from '../shared/cairo-date.js';
import { mobileSchema } from '../shared/mobile.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import { enquiryTopics, laterResults, placeTypes } from './enquiry.schema.js';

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
    topic: z.enum(enquiryTopics).optional(),
    reference: z
      .string()
      .regex(/^[A-Z0-9-]{4,20}$/)
      .optional(),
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

/** Who is next: visitors, places that want to join, later, or finished. */
export const enquiryTurns = ['contact', 'partner', 'later', 'done'] as const;
export const enquiryTurnSchema = z.enum(enquiryTurns).default('contact');
export type EnquiryTurn = (typeof enquiryTurns)[number];

export const setTopicSchema = z.strictObject({ topic: z.enum(enquiryTopics) });
export type SetTopic = z.infer<typeof setTopicSchema>;

const note = z.string().trim().min(2).max(500).optional();
export const recordCallSchema = z.discriminatedUnion('result', [
  z.strictObject({
    result: z.enum(laterResults),
    /** From tomorrow on. */
    callOn: z.iso
      .date()
      .refine((day) => day > cairoDate(new Date()) && isBookableDate(day)),
    note,
  }),
  z.strictObject({
    result: z.enum(['solved', 'spam', 'joining', 'not_suitable']),
    note,
  }),
]);
export type RecordCall = z.infer<typeof recordCallSchema>;
