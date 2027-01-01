import type { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';

export type NextStep =
  'read_prescription' | 'send_offers' | 'call_patient' | 'call_place' | 'visit';

const minute = 60_000;

/** How long each step may take, until the team agrees on its own promise. */
const allowed: Partial<Record<RequestStatus, number>> = {
  submitted: 90 * minute,
  in_review: 90 * minute,
  needs_answer: 24 * 60 * minute,
  accepted: 90 * minute,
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
export function dueAtOf(request: Facts): Date | null {
  if (request.dueAt) return request.dueAt;
  if (request.status === 'quoted') return request.offersExpireAt ?? null;
  const time = allowed[request.status];
  return time ? new Date(request.statusSince.getTime() + time) : null;
}
