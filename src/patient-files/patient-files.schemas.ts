import { z } from 'zod';
import { viewReasons } from './file-view.schema.js';

export const openFileSchema = z
  .strictObject({
    reason: z.enum(viewReasons),
    text: z.string().trim().min(3).max(200).optional(),
  })
  .refine(({ reason, text }) => reason !== 'other' || text, { path: ['text'] });
export type OpenFile = z.infer<typeof openFileSchema>;
