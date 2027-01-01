import { z } from 'zod';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { closeReasons } from './team-event.schema.js';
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

export const ownerFilterSchema = z.enum(['all', 'mine', 'none']).default('all');
export type OwnerFilter = z.infer<typeof ownerFilterSchema>;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

export const handOverSchema = z.strictObject({
  userId: objectIdSchema,
  note: text(1, 300).optional(),
});
export type HandOver = z.infer<typeof handOverSchema>;

const maxDaysToDue = 14;
export const changeDueSchema = z.strictObject({
  dueAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .refine(
      (at) =>
        +at > Date.now() && +at < Date.now() + maxDaysToDue * 24 * 60 * 60_000,
    ),
  reason: text(3, 200),
});
export type ChangeDue = z.infer<typeof changeDueSchema>;

export const addNoteSchema = z.strictObject({ text: text(2, 500) });
export type AddNote = z.infer<typeof addNoteSchema>;

export const closeRequestSchema = z
  .strictObject({
    reason: z.enum(closeReasons),
    text: text(3, 200).optional(),
  })
  .refine(({ reason, text }) => reason !== 'other' || text, { path: ['text'] });
export type CloseRequest = z.infer<typeof closeRequestSchema>;

export const setItemsSchema = z.strictObject({
  items: requestedItemsSchema.min(1),
});
export type SetItems = z.infer<typeof setItemsSchema>;

const question = z.string().trim().min(5).max(200);
export const askQuestionSchema = z.strictObject({
  question: z.strictObject({ ar: question, en: question.optional() }),
});
export type AskQuestion = z.infer<typeof askQuestionSchema>;
