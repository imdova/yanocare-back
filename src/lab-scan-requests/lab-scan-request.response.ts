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
  /** The question waiting for the patient's answer. */
  question: LocalizedText | null;
  items: {
    slug: string;
    kind: string;
    name: LocalizedText;
    side: BodySide | null;
  }[];
}

/** Offers run out on their own, so nobody has to change the saved status. */
function shownStatus({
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
    items: request.items.map((item) => ({
      slug: item.slug,
      kind: item.kind,
      name: { ar: item.nameAr, en: item.nameEn },
      side: item.side ?? null,
    })),
  };
}
