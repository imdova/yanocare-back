import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type {
  BodySide,
  LabScanRequestDocument,
} from './lab-scan-request.schema.js';
import type { RequestStatus } from './request-status.js';

export interface LabScanRequestResponse {
  reference: string;
  status: RequestStatus;
  createdAt: string;
  preferredDate: string | null;
  homeCollection: boolean;
  attachmentCount: number;
  items: {
    slug: string;
    kind: string;
    name: LocalizedText;
    side: BodySide | null;
  }[];
}

export function toLabScanRequestResponse(
  request: LabScanRequestDocument,
): LabScanRequestResponse {
  return {
    reference: request.reference,
    status: request.status,
    createdAt: request.createdAt.toISOString(),
    preferredDate: request.preferredDate ?? null,
    homeCollection: request.homeCollection,
    attachmentCount: request.attachmentCount,
    items: request.items.map((item) => ({
      slug: item.slug,
      kind: item.kind,
      name: { ar: item.nameAr, en: item.nameEn },
      side: item.side ?? null,
    })),
  };
}
