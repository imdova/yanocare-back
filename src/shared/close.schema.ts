import { z } from 'zod';

/** Why the team closed something a patient sent. */
export const closeReasons = [
  'patient_cancelled',
  'duplicate',
  'unreachable',
  'other',
] as const;
export type CloseReason = (typeof closeReasons)[number];

/** One of these reasons. "Other" has to say what it was. */
export const closeSchema = <const T extends readonly [string, ...string[]]>(
  reasons: T,
) =>
  z
    .strictObject({
      reason: z.enum(reasons),
      text: z.string().trim().min(3).max(200).optional(),
    })
    .refine(({ reason, text }) => reason !== 'other' || text, {
      path: ['text'],
    });
