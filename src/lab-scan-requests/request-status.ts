/** See "Request status" in the requirements. A split request shows its least advanced part. */
export const requestStatuses = [
  'submitted',
  'in_review',
  'needs_answer',
  'quoted',
  'accepted',
  'confirmed',
  'completed',
  'no_show',
  'expired',
  'cancelled',
] as const;
export type RequestStatus = (typeof requestStatuses)[number];

/** Nothing happens with these any more. */
export const closedStatuses: RequestStatus[] = [
  'completed',
  'no_show',
  'expired',
  'cancelled',
];
