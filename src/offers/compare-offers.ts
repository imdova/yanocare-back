import { visitTotal } from '../visits/visit-total.js';
import type { Offer } from './quote.schema.js';

export type OfferTag = 'nearest' | 'cheapest' | 'earliest';

export interface OfferFacts {
  total: number;
  availableItems: number;
  earliestAt: number;
  distanceKm: number;
}

export function offerFacts(offer: Offer): OfferFacts {
  const lines = offer.visits.flatMap((visit) => visit.lines);
  return {
    total: offer.visits.reduce((sum, visit) => sum + visitTotal(visit), 0),
    availableItems: lines.filter(({ price }) => price !== undefined).length,
    earliestAt: Math.min(...offer.visits.map((v) => v.slotAt.getTime())),
    distanceKm: offer.distanceKm,
  };
}

/**
 * Says what each offer is best at. One offer can win more than once. Only the
 * most complete offers compete on price, because fewer items always cost less.
 */
export function tagOffers(offers: OfferFacts[]): OfferTag[][] {
  const nearest = Math.min(...offers.map((o) => o.distanceKm));
  const earliest = Math.min(...offers.map((o) => o.earliestAt));
  const most = Math.max(...offers.map((o) => o.availableItems));
  const lowest = Math.min(
    ...offers.filter((o) => o.availableItems === most).map((o) => o.total),
  );
  return offers.map((offer) => {
    const wins: [OfferTag, boolean][] = [
      ['nearest', offer.distanceKm === nearest],
      ['cheapest', offer.availableItems === most && offer.total === lowest],
      ['earliest', offer.earliestAt === earliest],
    ];
    return wins.filter(([, won]) => won).map(([tag]) => tag);
  });
}
