import type { Types } from 'mongoose';
import type { AuditEntry } from '../audit/audit.service.js';
import type { Clarification } from '../lab-scan-requests/clarification.schema.js';
import type { StatusEvent } from '../lab-scan-requests/status-event.schema.js';
import { readVisitReason } from '../visit-board/visit-reason.js';
import type { StepKind } from '../visit-board/visit-steps.js';
import type { TeamEvent, TeamEventKind } from './team-event.schema.js';

export type RequestStepKind =
  | 'sent'
  | 'prescription_viewed'
  | 'items_saved'
  | 'asked'
  | 'answered'
  | 'offers_sent'
  | 'offers_automatic'
  | 'offer_chosen'
  | 'new_prices'
  | 'cancelled'
  | Exclude<TeamEventKind, 'note'>
  | `visit_${StepKind}`;

export interface RequestStep {
  kind: RequestStepKind;
  at: Date;
  actorUserId: Types.ObjectId;
  /** Free text, or the key of an answer or a reason to close. */
  note: string | null;
  toUserId?: Types.ObjectId;
  dueAt?: Date;
  /** The booking it was about, such as 482175-A. */
  code?: string;
}

interface History {
  events: StatusEvent[];
  questions: Clarification[];
  team: TeamEvent[];
  /** Each time someone opened a page of the prescription. */
  views: AuditEntry[];
}

const sameSitting = 10 * 60_000;

/** Everything that happened to one request, oldest first. */
export function requestSteps({
  events,
  questions,
  team,
  views,
}: History): RequestStep[] {
  return [
    ...fromStatus(events, questions),
    ...team.flatMap(({ kind, text, closeReason, ...event }) =>
      kind === 'note'
        ? []
        : [{ ...pick(event), kind, note: text ?? closeReason ?? null }],
    ),
    ...onePerSitting(views).map(({ at, actorUserId }) => ({
      kind: 'prescription_viewed' as const,
      at,
      actorUserId,
      note: null,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

const pick = ({
  at,
  actorUserId,
  toUserId,
  dueAt,
}: Omit<TeamEvent, 'kind'>) => ({ at, actorUserId, toUserId, dueAt });

function fromStatus(
  events: StatusEvent[],
  questions: Clarification[],
): RequestStep[] {
  const asked = questions.values();
  const answered = questions.filter(({ answer }) => answer).values();
  return events.flatMap<RequestStep>(
    ({ from, to, reason, at, actorUserId }) => {
      const step = (kind: RequestStepKind, note: string | null = null) => [
        { kind, at, actorUserId, note },
      ];
      if (!from) return step('sent');
      if (reason === 'items checked') return step('items_saved');
      if (reason === 'patient asked for new prices') return step('new_prices');
      if (reason === 'patient cancelled') return step('cancelled');
      if (reason?.startsWith('offers v')) {
        const automatic = reason.endsWith('from price lists');
        return step(automatic ? 'offers_automatic' : 'offers_sent');
      }
      const visit = readVisitReason(reason);
      if (visit) {
        const { kind, note, code } = visit;
        return [{ kind: `visit_${kind}`, at, actorUserId, note, code }];
      }
      // The team event beside it says why it was closed.
      if (reason) return [];
      if (to === 'needs_answer') {
        return step('asked', asked.next().value?.questionAr ?? null);
      }
      if (from === 'needs_answer') {
        return step('answered', answered.next().value?.answer ?? null);
      }
      return to === 'accepted' ? step('offer_chosen') : [];
    },
  );
}

/** Opening three pages, or the same page twice, is one visit to the file. */
function onePerSitting(views: AuditEntry[]): AuditEntry[] {
  const last = new Map<string, number>();
  return [...views]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .filter(({ actorUserId, at }) => {
      const before = last.get(actorUserId.toString());
      last.set(actorUserId.toString(), at.getTime());
      return before === undefined || at.getTime() - before > sameSitting;
    });
}
