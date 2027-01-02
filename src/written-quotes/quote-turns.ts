import type { QueryFilter } from 'mongoose';
import type { QuoteRequest } from './quote-request.schema.js';
import type { QuoteTurn } from './written-quotes.schemas.js';

/** Some quote can still be chosen today. */
const withValidQuote = (today: string) => ({
  quotes: {
    $elemMatch: {
      $or: [{ validUntil: null }, { validUntil: { $gte: today } }],
    },
  },
});

/** Quotes that all ended are our turn again, not the patient's. */
export function inTurn(
  turn: QuoteTurn,
  today: string,
): QueryFilter<QuoteRequest> {
  const valid = withValidQuote(today);
  switch (turn) {
    case 'team':
      return {
        $or: [{ status: 'submitted' }, { status: 'quoted', $nor: [valid] }],
      };
    case 'patient':
      return { status: 'quoted', ...valid };
    case 'call':
      return { status: 'chosen' };
    case 'done':
      return { status: { $in: ['closed', 'cancelled'] } };
  }
}

/** Every quote is past its date, so none can be chosen. */
export const isExpired = (
  { status, quotes }: Pick<QuoteRequest, 'status' | 'quotes'>,
  today: string,
): boolean =>
  status === 'quoted' &&
  quotes.every(({ validUntil }) => validUntil && validUntil < today);

/** Something our team has to do now. */
export const waitsForTeam = (today: string): QueryFilter<QuoteRequest> => ({
  $or: [inTurn('team', today), inTurn('call', today)],
});
