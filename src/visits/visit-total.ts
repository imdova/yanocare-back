import type { Visit } from './visit.schema.js';

/** Whole piastres, with home collection when there is one. */
export function visitTotal(
  visit: Pick<Visit, 'lines' | 'homeCollectionFee'>,
): number {
  return visit.lines.reduce(
    (sum, { price }) => sum + (price ?? 0),
    visit.homeCollectionFee ?? 0,
  );
}
