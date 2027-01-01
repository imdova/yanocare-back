import { z } from 'zod';

export const boardViews = [
  'place',
  'patient',
  'today',
  'upcoming',
  'done',
] as const;
export const boardViewSchema = z.enum(boardViews).default('place');
export type BoardView = (typeof boardViews)[number];

/** Such as 482175-A for a lab or scan centre, and 482175-D for a doctor. */
export const visitCodeSchema = z.string().regex(/^\d{6}-[A-Z]$/);
