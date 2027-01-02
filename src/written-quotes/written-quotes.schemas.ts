import { z } from 'zod';
import { closeSchema } from '../shared/close.schema.js';
import { jsonForm } from '../shared/json-form.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import {
  askedStates,
  callResults,
  careTypes,
  quoteCancelReasons,
  quotedServices,
  startTimes,
} from './quote-request.schema.js';

export const quoteReferenceSchema = z.string().regex(/^YQ-\d{6}$/);
const line = z.string().trim().min(2).max(160);

export const createQuoteRequestSchema = jsonForm(
  z
    .strictObject({
      submissionId: z.uuid(),
      service: z.enum(quotedServices),
      need: line,
      details: z.string().trim().max(600).optional(),
      care: z
        .strictObject({
          type: z.enum(careTypes),
          hoursPerDay: z.int().min(1).max(24),
          days: z.int().min(1).max(365),
        })
        .optional(),
      area: slugSchema,
      when: z.enum(startTimes),
      patient: z.strictObject({
        relation: z.enum(['self', 'family']),
        name: z.string().trim().min(2).max(80),
      }),
      locale: z.enum(['ar', 'en']).default('ar'),
      healthConsent: z.literal(true),
      termsConsent: z.literal(true),
    })
    .refine(({ service, care }) => (service === 'nursing-care') === !!care, {
      path: ['care'],
    }),
);
export type CreateQuoteRequest = z.infer<typeof createQuoteRequestSchema>;

export const sendQuotesSchema = z.strictObject({
  quotes: z
    .array(
      z.strictObject({
        place: line,
        doctor: line.optional(),
        total: z.int().min(1).max(1_000_000_000),
        includes: z.array(line).max(15),
        excludes: z.array(line).max(15),
        stay: line.optional(),
        validUntil: z.iso.date().optional(),
      }),
    )
    .min(1)
    .max(5),
});
export type SendQuotes = z.infer<typeof sendQuotesSchema>;

export const chooseQuoteSchema = z.strictObject({ quoteId: objectIdSchema });
export type ChooseQuote = z.infer<typeof chooseQuoteSchema>;

export const askPlaceSchema = z.strictObject({ name: line });
export type AskPlace = z.infer<typeof askPlaceSchema>;

export const askedStateSchema = z.strictObject({ state: z.enum(askedStates) });
export type SetAskedState = z.infer<typeof askedStateSchema>;

export const callResultSchema = z.strictObject({
  result: z.enum(callResults),
  text: z.string().trim().min(3).max(300).optional(),
});
export type RecordCall = z.infer<typeof callResultSchema>;

export const cancelQuoteSchema = closeSchema(quoteCancelReasons);
export type CancelQuote = z.infer<typeof cancelQuoteSchema>;

/** Whose turn it is. */
export const quoteTurns = ['team', 'patient', 'call', 'done'] as const;
export const quoteTurnSchema = z.enum(quoteTurns).default('team');
export type QuoteTurn = (typeof quoteTurns)[number];
