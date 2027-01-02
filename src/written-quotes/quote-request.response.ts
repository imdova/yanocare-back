import type {
  QuoteRequest,
  QuoteRequestDocument,
} from './quote-request.schema.js';

export interface QuoteRequestResponse extends Pick<
  QuoteRequest,
  'reference' | 'service' | 'need' | 'when' | 'status'
> {
  details: string | null;
  care: { type: string; hoursPerDay: number; days: number } | null;
  createdAt: string;
  statusSince: string;
  fileCount: number;
  /** Anything `null` or empty was not in the paper the place sent. */
  quotes: {
    id: string;
    place: string;
    doctor: string | null;
    total: number;
    includes: string[];
    excludes: string[];
    stay: string | null;
    validUntil: string | null;
  }[];
  chosenQuoteId: string | null;
}

export function toQuoteResponse(
  request: QuoteRequestDocument,
): QuoteRequestResponse {
  const { care } = request;
  return {
    reference: request.reference,
    service: request.service,
    need: request.need,
    details: request.details ?? null,
    care: care
      ? { type: care.type, hoursPerDay: care.hoursPerDay, days: care.days }
      : null,
    when: request.when,
    status: request.status,
    createdAt: request.createdAt.toISOString(),
    statusSince: request.statusSince.toISOString(),
    fileCount: request.files.length,
    quotes: request.quotes.map((quote) => ({
      id: quote._id.toString(),
      place: quote.place,
      doctor: quote.doctor ?? null,
      total: quote.total,
      includes: quote.includes,
      excludes: quote.excludes,
      stay: quote.stay ?? null,
      validUntil: quote.validUntil ?? null,
    })),
    chosenQuoteId: request.chosenQuoteId?.toString() ?? null,
  };
}
