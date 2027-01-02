import { scanGroupOf } from '../catalogue/scan-group.js';
import type { Visit } from '../visits/visit.schema.js';
import type { SafetyAnswers, SafetyReply } from './safety-answers.schema.js';
import type {
  SafetyGroup,
  SafetyQuestion,
  SafetyQuestionSet,
} from './safety-question-set.schema.js';

type Approved = Pick<SafetyQuestionSet, 'version' | 'questions'>;

/** Which questions one visit needs, from the scans it will do. */
function groupsOf({ providerType, lines }: Visit): Set<SafetyGroup> {
  if (providerType !== 'scan_centre') return new Set();
  return new Set(
    lines
      .filter(({ price }) => price !== undefined)
      .flatMap(({ nameEn, contrast }): SafetyGroup[] => {
        const group = scanGroupOf(nameEn);
        return [
          ...(group === 'mri' || group === 'ct' ? [group] : []),
          ...(contrast === 'with' ? (['contrast'] as const) : []),
        ];
      }),
  );
}

/** The same sentence in two groups is asked once. */
export function questionsFor(
  visits: Visit[],
  { questions }: Approved,
): SafetyQuestion[] {
  const groups = new Set(visits.flatMap((visit) => [...groupsOf(visit)]));
  const byText = new Map<string, SafetyQuestion>();
  for (const question of questions) {
    if (groups.has(question.group) && !byText.has(question.textAr)) {
      byText.set(question.textAr, question);
    }
  }
  return [...byText.values()];
}

/**
 * The answers that belong to one visit of an offer. Null when it needs none, or
 * 'missing' when the patient has not answered them all.
 */
export function answersFor(
  visit: Visit,
  offer: Visit[],
  set: Approved,
  replies: Map<string, SafetyReply>,
): SafetyAnswers | null | 'missing' {
  const byText = new Map(
    questionsFor(offer, set).map(({ id, textAr }) => [textAr, replies.get(id)]),
  );
  const answers = questionsFor([visit], set).map(({ textAr, textEn }) => ({
    textAr,
    textEn,
    reply: byText.get(textAr),
  }));
  if (answers.length === 0) return null;
  const given = answers.filter(
    (answer): answer is typeof answer & { reply: SafetyReply } =>
      answer.reply !== undefined,
  );
  return given.length === answers.length
    ? { version: set.version, answers: given }
    : 'missing';
}
