import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type {
  BodySide,
  Contrast,
  LabScanRequestDocument,
  RequestedItem,
} from './lab-scan-request.schema.js';
import type { RequestStatus } from './request-status.js';

export interface ItemResponse {
  slug: string;
  kind: string;
  name: LocalizedText;
  side: BodySide | null;
  contrast: Contrast | null;
}

export interface LabScanRequestResponse {
  reference: string;
  status: RequestStatus;
  createdAt: string;
  preferredDate: string | null;
  homeCollection: boolean;
  attachmentCount: number;
  /** The question waiting for the patient's answer. */
  question: LocalizedText | null;
  items: ItemResponse[];
}

export function toItemResponse(item: RequestedItem): ItemResponse {
  return {
    slug: item.slug,
    kind: item.kind,
    name: { ar: item.nameAr, en: item.nameEn },
    side: item.side ?? null,
    contrast: item.contrast ?? null,
  };
}

/** Offers run out on their own, so nobody has to change the saved status. */
export function shownStatus({
  status,
  offersExpireAt,
}: LabScanRequestDocument): RequestStatus {
  const expired = offersExpireAt && offersExpireAt.getTime() <= Date.now();
  return status === 'quoted' && expired ? 'expired' : status;
}

export function toLabScanRequestResponse(
  request: LabScanRequestDocument,
): LabScanRequestResponse {
  const open =
    request.status === 'needs_answer' ? request.clarifications.at(-1) : null;
  return {
    reference: request.reference,
    status: shownStatus(request),
    createdAt: request.createdAt.toISOString(),
    preferredDate: request.preferredDate ?? null,
    homeCollection: request.homeCollection,
    attachmentCount: request.attachmentCount,
    question: open
      ? { ar: open.questionAr, en: open.questionEn ?? open.questionAr }
      : null,
    items: request.items.map(toItemResponse),
  };
}
