import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { questionsFor } from '../safety-questions/ask-safety.js';
import type { SafetyQuestionSet } from '../safety-questions/safety-question-set.schema.js';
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
    /** To answer before choosing it. Empty for most offers. */
    safetyQuestions: { id: string; text: LocalizedText }[];
  }[];
  /** Goes back with the answers. Null while no version is approved. */
  safetyVersion: number | null;
}

export function toOffersResponse(
  quote: QuoteDocument,
  safety: SafetyQuestionSet | null = null,
): OffersResponse {
  const facts = quote.offers.map(offerFacts);
  const tags = tagOffers(facts);
  return {
    expiresAt: quote.expiresAt.toISOString(),
    safetyVersion: safety?.version ?? null,
    offers: quote.offers.map((offer, index) => ({
      id: offer._id.toString(),
      tags: tags[index],
      distanceKm: offer.distanceKm,
      earliestAt: new Date(facts[index].earliestAt).toISOString(),
      total: facts[index].total,
      availableItems: facts[index].availableItems,
      itemCount: offer.visits.flatMap((visit) => visit.lines).length,
      visits: offer.visits.map(toVisitResponse),
      safetyQuestions: safety
        ? questionsFor(offer.visits, safety).map(({ id, textAr, textEn }) => ({
            id,
            text: { ar: textAr, en: textEn },
          }))
        : [],
    })),
  };
}
