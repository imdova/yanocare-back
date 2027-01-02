/** What someone can wait for, and how long until it is late. */
const usual = {
  /** A new request of tests or scans. */
  request: { unit: 'hours', amount: 1.5 },
  /** A place has to agree to a visit. */
  place: { unit: 'hours', amount: 1.5 },
  /** Every step of a medicine order. */
  order: { unit: 'hours', amount: 1 },
  /** The patient chose a written quote, and waits for a call. */
  quoteCall: { unit: 'hours', amount: 3 },
  complaint: { unit: 'hours', amount: 4 },
  quote: { unit: 'days', amount: 1 },
  question: { unit: 'days', amount: 1 },
  doctorAnswer: { unit: 'days', amount: 2 },
  message: { unit: 'days', amount: 1 },
  orderReturn: { unit: 'days', amount: 1 },
  /** We asked the patient something. */
  patientAnswer: { unit: 'days', amount: 1 },
} as const satisfies Record<string, { unit: 'hours' | 'days'; amount: number }>;

export type DeadlineKind = keyof typeof usual;
export const deadlineKinds = Object.keys(usual) as DeadlineKind[];
/** Hours or days, by kind. */
export type Limits = Record<DeadlineKind, number>;

export const unitOf = (kind: DeadlineKind) => usual[kind].unit;

/** What the team chose, and the usual limit for the rest. */
export const limitsFrom = (chosen: Partial<Limits>): Limits =>
  Object.fromEntries(
    deadlineKinds.map((kind) => [kind, chosen[kind] ?? usual[kind].amount]),
  ) as Limits;
