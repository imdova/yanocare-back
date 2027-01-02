import { z } from 'zod';
import { specialtySlugs } from '../doctors/specialties.js';
import { slugSchema } from '../shared/slug.schema.js';
import { ageGroups, questionCloseReasons } from './doctor-question.schema.js';

export const askQuestionSchema = z.strictObject({
  submissionId: z.uuid(),
  specialty: z.enum(specialtySlugs),
  text: z.string().trim().min(15).max(500),
  ageGroup: z.enum(ageGroups),
  locale: z.enum(['ar', 'en']).default('ar'),
  healthConsent: z.literal(true),
});
export type AskQuestion = z.infer<typeof askQuestionSchema>;

export const searchAnswersSchema = z.strictObject({
  q: z.string().trim().max(80).default(''),
  specialty: z.enum(specialtySlugs).optional(),
});
export type SearchAnswers = z.infer<typeof searchAnswersSchema>;

export const answerQuestionSchema = z.strictObject({
  /** The doctor who wrote or approved the answer. */
  doctor: slugSchema,
  question: z.string().trim().min(15).max(500),
  answer: z.string().trim().min(20).max(3000),
  isPublic: z.boolean(),
});
export type AnswerQuestion = z.infer<typeof answerQuestionSchema>;

export const sendQuestionSchema = z.strictObject({ doctor: slugSchema });
export type SendQuestion = z.infer<typeof sendQuestionSchema>;

export const closeQuestionSchema = z.strictObject({
  reason: z.enum(questionCloseReasons),
});
export type CloseQuestion = z.infer<typeof closeQuestionSchema>;

/** Whose turn it is, or who reads the answer. */
export const questionTurns = [
  'team',
  'doctor',
  'published',
  'private',
  'closed',
] as const;
export const questionTurnSchema = z.enum(questionTurns).default('team');
export type QuestionTurn = (typeof questionTurns)[number];
