import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type {
  BodySide,
  Contrast,
} from '../lab-scan-requests/lab-scan-request.schema.js';
import { visitTotal } from './visit-total.js';
import type { Visit } from './visit.schema.js';

export interface VisitResponse {
  providerType: string;
  provider: LocalizedText;
  branch: LocalizedText;
  address: LocalizedText;
  slotAt: string;
  /** Prices are whole piastres. `null` means not available at this branch. */
  lines: {
    slug: string;
    name: LocalizedText;
    side: BodySide | null;
    contrast: Contrast | null;
    price: number | null;
  }[];
  homeCollectionFee: number | null;
  total: number;
  exclusions: LocalizedText | null;
  preparation: LocalizedText | null;
}

/** Arabic is always written. English falls back to it. */
function optionalText(ar?: string, en?: string): LocalizedText | null {
  return ar ? { ar, en: en ?? ar } : null;
}

export function toVisitResponse(visit: Visit): VisitResponse {
  return {
    providerType: visit.providerType,
    provider: { ar: visit.providerAr, en: visit.providerEn },
    branch: { ar: visit.branchAr, en: visit.branchEn },
    address: { ar: visit.addressAr, en: visit.addressEn },
    slotAt: visit.slotAt.toISOString(),
    lines: visit.lines.map(
      ({ slug, nameAr, nameEn, side, contrast, price }) => ({
        slug,
        name: { ar: nameAr, en: nameEn },
        side: side ?? null,
        contrast: contrast ?? null,
        price: price ?? null,
      }),
    ),
    homeCollectionFee: visit.homeCollectionFee ?? null,
    total: visitTotal(visit),
    exclusions: optionalText(visit.exclusionsAr, visit.exclusionsEn),
    preparation: optionalText(visit.preparationAr, visit.preparationEn),
  };
}
