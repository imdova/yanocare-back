import type { RequestStatus } from '../lab-scan-requests/request-status.js';

/** Whose turn it is, or how it ended. */
const stageOf = {
  submitted: 'team',
  in_review: 'team',
  needs_answer: 'patient',
  quoted: 'patient',
  accepted: 'place',
  confirmed: 'booked',
  completed: 'completed',
  no_show: 'absent',
  expired: 'stopped',
  cancelled: 'stopped',
} as const satisfies Record<RequestStatus, string>;
export type Stage = (typeof stageOf)[RequestStatus];
export type Stages = Record<Stage, number>;

/** Every request is in one stage, so they add up to all of them. */
export function countStages(statuses: RequestStatus[]): Stages {
  const stages: Stages = {
    team: 0,
    patient: 0,
    place: 0,
    booked: 0,
    completed: 0,
    absent: 0,
    stopped: 0,
  };
  for (const status of statuses) stages[stageOf[status]]++;
  return stages;
}
