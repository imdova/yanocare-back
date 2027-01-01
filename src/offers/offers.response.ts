import {
  toVisitResponse,
  type VisitResponse,
} from '../visits/visit.response.js';
import { offerFacts, tagOffers, type OfferTag } from './compare-offers.js';
import type { QuoteDocument } from './quote.schema.js';

export interface OffersResponse {
  expiresAt: string;
  offers: {
    id: string;
    tags: OfferTag[];
    distanceKm: number;
    earliestAt: string;
    /** Whole piastres, for the available items only. */
    total: number;
    availableItems: number;
    itemCount: number;
    visits: VisitResponse[];
  }[];
}

export function toOffersResponse(quote: QuoteDocument): OffersResponse {
  const facts = quote.offers.map(offerFacts);
  const tags = tagOffers(facts);
  return {
    expiresAt: quote.expiresAt.toISOString(),
    offers: quote.offers.map((offer, index) => ({
      id: offer._id.toString(),
      tags: tags[index],
      distanceKm: offer.distanceKm,
      earliestAt: new Date(facts[index].earliestAt).toISOString(),
      total: facts[index].total,
      availableItems: facts[index].availableItems,
      itemCount: offer.visits.flatMap((visit) => visit.lines).length,
      visits: offer.visits.map(toVisitResponse),
    })),
  };
}
