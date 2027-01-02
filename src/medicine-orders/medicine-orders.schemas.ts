import { z } from 'zod';
import { jsonForm } from '../shared/json-form.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';
import { closeSchema } from '../shared/close.schema.js';
import {
  cancelReasons,
  declineReasons,
  deliveryTimes,
  substituteChoices,
} from './medicine-order.schema.js';
import { patientSchema } from '../shared/patient.schema.js';

export const orderReferenceSchema = z.string().regex(/^YM-\d{6}$/);
const medicine = z.string().trim().min(2).max(120);
const quantity = z.int().min(1).max(20);
const piastres = z.int().min(0).max(100_000_000);

export const createOrderSchema = jsonForm(
  z.strictObject({
    submissionId: z.uuid(),
    /** May be empty when there is a photo. */
    items: z.array(z.strictObject({ name: medicine, quantity })).max(30),
    area: slugSchema,
    address: z.string().trim().min(10).max(300),
    deliverAt: z.enum(deliveryTimes),
    substitutes: z.enum(substituteChoices),
    patient: patientSchema,
    locale: z.enum(['ar', 'en']).default('ar'),
    healthConsent: z.literal(true),
    termsConsent: z.literal(true),
  }),
);
export type CreateOrder = z.infer<typeof createOrderSchema>;

export const cancelOrderSchema = closeSchema(cancelReasons);
export type CancelOrder = z.infer<typeof cancelOrderSchema>;

export const declineOrderSchema = closeSchema(declineReasons);
export type DeclineOrder = z.infer<typeof declineOrderSchema>;

export const assignSchema = z.strictObject({ branchId: objectIdSchema });
export type Assign = z.infer<typeof assignSchema>;

export const priceOrderSchema = z
  .strictObject({
    lines: z
      .array(
        z.strictObject({
          name: medicine,
          quantity,
          /** `null` means not available. */
          price: piastres.min(1).nullable(),
          insteadOf: medicine.optional(),
        }),
      )
      .min(1)
      .max(40),
    deliveryFee: piastres,
    note: z.string().trim().max(300).optional(),
  })
  .refine(({ lines }) => lines.some(({ price }) => price !== null), {
    path: ['lines'],
  });
export type PriceOrder = z.infer<typeof priceOrderSchema>;

export const acceptOrderSchema = z.strictObject({
  /** Other brands the patient does not want. */
  refusedLines: z.array(objectIdSchema).max(40).default([]),
  /** The total on the screen, so nobody agrees to a price they did not see. */
  total: piastres.min(1),
});
export type AcceptOrder = z.infer<typeof acceptOrderSchema>;

export const askReturnSchema = z.strictObject({
  items: z.array(medicine).min(1).max(40),
  reason: z.string().trim().min(3).max(300),
});
export type AskReturn = z.infer<typeof askReturnSchema>;

export const answerReturnSchema = z.strictObject({
  answer: z.string().trim().min(3).max(300),
});
export type AnswerReturn = z.infer<typeof answerReturnSchema>;

/** What a pharmacy does next. */
export const pharmacyViews = [
  'price',
  'patient',
  'prepare',
  'delivery',
  'returns',
  'done',
] as const;
export const pharmacyViewSchema = z.enum(pharmacyViews).default('price');
export type PharmacyView = (typeof pharmacyViews)[number];

/** Whose turn it is. */
export const orderTurns = [
  'team',
  'pharmacy',
  'patient',
  'delivery',
  'returns',
  'done',
] as const;
export const orderTurnSchema = z.enum(orderTurns).default('team');
export type OrderTurn = (typeof orderTurns)[number];
