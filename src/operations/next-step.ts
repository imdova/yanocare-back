import type { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { DeadlineKind } from '../team-rules/deadlines.js';
import type { Deadline } from '../team-rules/team-rules.service.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';

export type NextStep =
  'read_prescription' | 'send_offers' | 'call_patient' | 'call_place' | 'visit';

/** What each status waits for. The team chose how long that may take. */
const waitsFor: Partial<Record<RequestStatus, DeadlineKind>> = {
  submitted: 'request',
  in_review: 'request',
  needs_answer: 'patientAnswer',
  accepted: 'place',
};

type Facts = Pick<
  LabScanRequest,
  'status' | 'statusSince' | 'items' | 'dueAt' | 'offersExpireAt'
>;

/** Null when nothing is left to do. */
export function nextStepOf(
  { status, items }: Pick<Facts, 'status' | 'items'>,
  /** Every place that has not answered offered another time. */
  patientDecides = false,
): NextStep | null {
  switch (status) {
    case 'submitted':
    case 'in_review':
      return items.length === 0 ? 'read_prescription' : 'send_offers';
    case 'needs_answer':
    case 'quoted':
    case 'expired':
      return 'call_patient';
    case 'accepted':
      return patientDecides ? 'call_patient' : 'call_place';
    case 'confirmed':
      return 'visit';
    default:
      return null;
  }
}

/** A time the team chose, or the usual one for this step. */
export function dueAtOf(request: Facts, deadline: Deadline): Date | null {
  if (request.dueAt) return request.dueAt;
  if (request.status === 'quoted') return request.offersExpireAt ?? null;
  const kind = waitsFor[request.status];
  return kind ? deadline(kind, request.statusSince) : null;
}
