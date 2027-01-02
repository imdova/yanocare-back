import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  needsReview,
  type SafetyAnswers,
  type SafetyReply,
} from './safety-answers.schema.js';

/** For the place and the team. */
export interface SafetyResponse {
  answers: { text: LocalizedText; reply: SafetyReply }[];
  /** The place has to read them before it agrees to a time. */
  needsReview: boolean;
  reviewedAt: string | null;
}

export function toSafetyResponse(
  safety: SafetyAnswers | undefined,
): SafetyResponse | null {
  return safety
    ? {
        answers: safety.answers.map(({ textAr, textEn, reply }) => ({
          text: { ar: textAr, en: textEn },
          reply,
        })),
        needsReview: needsReview(safety),
        reviewedAt: safety.reviewedAt?.toISOString() ?? null,
      }
    : null;
}
