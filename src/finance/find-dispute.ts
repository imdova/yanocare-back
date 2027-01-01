import type { DisputeReason } from './dispute.schema.js';

interface SettledVisit {
  status: string;
  feedback?: { visited: boolean; priceMatched?: boolean };
}

/** What the two sides disagree about, if anything. */
export function findDispute({
  status,
  feedback,
}: SettledVisit): DisputeReason | null {
  if (!feedback) return null;
  if (feedback.priceMatched === false) return 'price';
  if (status === 'completed' && !feedback.visited) return 'not_visited';
  if (status === 'no_show' && feedback.visited) return 'visited';
  return null;
}
