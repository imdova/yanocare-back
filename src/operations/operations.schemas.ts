import { z } from 'zod';
import { requestedItemsSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';

export const setItemsSchema = z.strictObject({
  items: requestedItemsSchema.min(1),
});
export type SetItems = z.infer<typeof setItemsSchema>;

const question = z.string().trim().min(5).max(200);
export const askQuestionSchema = z.strictObject({
  question: z.strictObject({ ar: question, en: question.optional() }),
});
export type AskQuestion = z.infer<typeof askQuestionSchema>;

export const confirmBookingSchema = z.strictObject({
  slotAt: z.iso.datetime({ offset: true }),
});
export type ConfirmBooking = z.infer<typeof confirmBookingSchema>;

export const declineBookingSchema = z.strictObject({
  reason: z.string().trim().min(3).max(200),
});
export type DeclineBooking = z.infer<typeof declineBookingSchema>;
