import { z } from 'zod';
import { requestedItemsSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';

export const queueGroups = [
  'ours',
  'patient',
  'places',
  'booked',
  'done',
] as const;
export const queueGroupSchema = z.enum(queueGroups).default('ours');
export type QueueGroup = (typeof queueGroups)[number];

export const setItemsSchema = z.strictObject({
  items: requestedItemsSchema.min(1),
});
export type SetItems = z.infer<typeof setItemsSchema>;

const question = z.string().trim().min(5).max(200);
export const askQuestionSchema = z.strictObject({
  question: z.strictObject({ ar: question, en: question.optional() }),
});
export type AskQuestion = z.infer<typeof askQuestionSchema>;
