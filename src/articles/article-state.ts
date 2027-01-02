import { addDays, cairoDate } from '../shared/cairo-date.js';
import type { Article, ArticleContent, ArticleText } from './article.schema.js';

/** What a draft still needs before patients can read it. */
export const articleGaps = [
  'summary',
  'sections',
  'writer',
  'sources',
  'english',
] as const;
export type ArticleGap = (typeof articleGaps)[number];

const isComplete = ({ title, summary, sections }: ArticleText) =>
  Boolean(title && summary && sections.length > 0);

export function gapsIn(content: ArticleContent): ArticleGap[] {
  const { ar, en, writerName, writerJob, sources } = content;
  const missing: Record<ArticleGap, boolean> = {
    summary: !ar.summary,
    sections: ar.sections.length === 0,
    writer: !writerName || !writerJob,
    sources: sources.length === 0,
    // No translation is fine. Half of one is not.
    english: Boolean(en && !isComplete(en)),
  };
  return articleGaps.filter((gap) => missing[gap]);
}

/** Medical text is read again by a doctor every year. */
const reviewDays = 365;
export const needsNewReview = (
  reviewedOn: string,
  today = cairoDate(new Date()),
): boolean => addDays(reviewedOn, reviewDays) < today;

export const articleStates = ['draft', 'changed', 'old', 'published'] as const;
export type ArticleState = (typeof articleStates)[number];

/** `changed` is published, with a newer draft that no doctor approved yet. */
export function stateOf(
  { published, savedAt }: Pick<Article, 'published' | 'savedAt'>,
  today?: string,
): ArticleState {
  if (!published) return 'draft';
  if (savedAt > published.at) return 'changed';
  return needsNewReview(published.reviewedOn, today) ? 'old' : 'published';
}

const wordsPerMinute = 180;
export function readingMinutes({ summary, sections }: ArticleText): number {
  const words = [summary, ...sections.flatMap((s) => [s.heading, s.text])]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / wordsPerMinute));
}
