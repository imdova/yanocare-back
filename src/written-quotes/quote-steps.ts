import type { Types } from 'mongoose';
import type { AuditEntry } from '../audit/audit.service.js';
import { onePerSitting } from '../audit/one-per-sitting.js';
import type {
  CallResult,
  QuoteEventKind,
  QuoteRequest,
} from './quote-request.schema.js';

export type QuoteStepKind = QuoteEventKind | 'submitted' | 'reports_viewed';

export interface QuoteStep {
  kind: QuoteStepKind;
  at: Date;
  actorUserId: Types.ObjectId;
  place: string | null;
  result: CallResult | null;
  /** Free text, or the key of a reason to cancel. */
  note: string | null;
}

/** Everything that happened to one request, oldest first. */
export function quoteSteps(
  {
    events,
    userId,
    createdAt,
  }: Pick<QuoteRequest, 'events' | 'userId' | 'createdAt'>,
  views: AuditEntry[],
): QuoteStep[] {
  const plain = { place: null, result: null, note: null };
  const steps: QuoteStep[] = [
    { kind: 'submitted', at: createdAt, actorUserId: userId, ...plain },
    ...events.map(({ kind, at, actorUserId, place, result, reason, text }) => ({
      kind,
      at,
      actorUserId,
      place: place ?? null,
      result: result ?? null,
      note: text ?? reason ?? null,
    })),
    ...onePerSitting(views).map(({ at, actorUserId }) => ({
      kind: 'reports_viewed' as const,
      at,
      actorUserId,
      ...plain,
    })),
  ];
  return steps.sort((a, b) => a.at.getTime() - b.at.getTime());
}
