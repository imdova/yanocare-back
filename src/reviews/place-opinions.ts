import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { ReviewKind } from './reviews.schemas.js';

/** What one patient said after one visit. */
export interface Opinion {
  place: string;
  kind: ReviewKind;
  name: LocalizedText;
  branch: LocalizedText | null;
  rating?: number;
  at?: Date;
  priceMatched?: boolean;
}

export interface PlaceOpinion extends Pick<
  Opinion,
  'place' | 'kind' | 'name' | 'branch'
> {
  /** One digit after the point. */
  average: number;
  count: number;
  /** How many gave 1, 2, 3, 4 and 5. */
  split: number[];
  /** 0 to 100. Null when nobody was asked about the price. */
  priceMatched: number | null;
  /** The last 30 days beside everything before. Null while there is too little. */
  trend: 'better' | 'same' | 'worse' | null;
}

const recent = 30 * 24 * 60 * 60_000;
/** Fewer than this on either side says nothing. */
const enough = 3;
const clearChange = 0.3;

/** One line for each place and doctor with a rating, the lowest first. */
export function placeOpinions(
  opinions: Opinion[],
  now = Date.now(),
): PlaceOpinion[] {
  const byPlace = new Map<string, Opinion[]>();
  for (const opinion of opinions) {
    const said = byPlace.get(opinion.place);
    if (said) said.push(opinion);
    else byPlace.set(opinion.place, [opinion]);
  }
  return [...byPlace.values()]
    .flatMap((said) => {
      const ratings = said.flatMap(({ rating, at }) =>
        rating && at ? [{ rating, at: at.getTime() }] : [],
      );
      if (ratings.length === 0) return [];
      const { place, kind, name, branch } = said.at(-1)!;
      const prices = said.flatMap(({ priceMatched }) => priceMatched ?? []);
      return [
        {
          place,
          kind,
          name,
          branch,
          average: Math.round(mean(ratings) * 10) / 10,
          count: ratings.length,
          split: [1, 2, 3, 4, 5].map(
            (value) => ratings.filter(({ rating }) => rating === value).length,
          ),
          priceMatched:
            prices.length > 0
              ? Math.round(
                  (prices.filter(Boolean).length / prices.length) * 100,
                )
              : null,
          trend: trendOf(ratings, now),
        },
      ];
    })
    .sort((a, b) => a.average - b.average || b.count - a.count);
}

interface Rated {
  rating: number;
  at: number;
}

const mean = (rows: Rated[]) =>
  rows.reduce((sum, { rating }) => sum + rating, 0) / rows.length;

function trendOf(ratings: Rated[], now: number): PlaceOpinion['trend'] {
  const last = ratings.filter(({ at }) => now - at <= recent);
  const before = ratings.filter(({ at }) => now - at > recent);
  if (last.length < enough || before.length < enough) return null;
  const change = mean(last) - mean(before);
  if (Math.abs(change) < clearChange) return 'same';
  return change > 0 ? 'better' : 'worse';
}
