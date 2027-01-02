import { z } from 'zod';
import { cairoDate } from '../shared/cairo-date.js';
import { safetyReplies } from './safety-answers.schema.js';
import { safetyGroups } from './safety-question-set.schema.js';

const text = z.string().trim().min(5).max(200);

export const saveDraftSchema = z.strictObject({
  questions: z
    .array(
      z.strictObject({
        id: z.uuid(),
        group: z.enum(safetyGroups),
        text: z.strictObject({ ar: text, en: text }),
      }),
    )
    .max(40)
    .refine(
      (rows) => new Set(rows.map(({ id }) => id)).size === rows.length,
      'Repeated question',
    ),
});
export type SaveDraft = z.infer<typeof saveDraftSchema>;

export const approveDraftSchema = z.strictObject({
  doctorName: z.string().trim().min(3).max(100),
  licenceNumber: z.string().trim().min(2).max(40),
  approvedOn: z.iso.date().refine((date) => date <= cairoDate(new Date())),
  /** The radiologist read every question. */
  reviewed: z.literal(true),
  /** The draft as it was on the screen, so nobody approves another text. */
  draftSavedAt: z.iso.datetime(),
});
export type ApproveDraft = z.infer<typeof approveDraftSchema>;

/** What the patient answers while choosing an offer. */
export const safetyRepliesSchema = z.strictObject({
  version: z.int(),
  replies: z
    .array(z.strictObject({ id: z.uuid(), reply: z.enum(safetyReplies) }))
    .max(40),
});
export type SafetyReplies = z.infer<typeof safetyRepliesSchema>;
