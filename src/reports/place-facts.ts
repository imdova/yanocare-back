import type { Types } from 'mongoose';
import type { BookingStatus } from '../bookings/booking-status.js';
import { middleOf } from '../shared/middle-of.js';

interface Step {
  actorUserId: Types.ObjectId;
  at: Date;
}

/** What is known about one visit that a place was asked for. */
export interface PlaceFact {
  status: BookingStatus;
  /** How long the place, or our team for it, took to answer. */
  answeredAfter?: number;
  priceMatched?: boolean;
}

export interface PlaceSummary {
  asked: number;
  /** Agreed, and did not withdraw. */
  agreed: number;
  declined: number;
  /** Not answered yet. */
  waiting: number;
  completed: number;
  absent: number;
  priceAnswers: number;
  priceDiffered: number;
  typicalMinutes: number | null;
}

/** The first step by anyone but the patient is the answer of the place. */
export function answeredAfter(
  askedAt: Date,
  patient: Types.ObjectId,
  steps: Step[],
): number | undefined {
  const answers = steps
    .filter(
      ({ actorUserId, at }) => !actorUserId.equals(patient) && at > askedAt,
    )
    .map(({ at }) => +at - +askedAt);
  return answers.length > 0 ? Math.min(...answers) : undefined;
}

export function summarisePlace(facts: PlaceFact[]): PlaceSummary {
  const count = (...statuses: BookingStatus[]) =>
    facts.filter(({ status }) => statuses.includes(status)).length;
  const waits = facts.flatMap((fact) => fact.answeredAfter ?? []);
  const prices = facts.flatMap(({ priceMatched }) => priceMatched ?? []);
  return {
    asked: facts.length,
    agreed: count('confirmed', 'completed', 'no_show'),
    declined: count('declined'),
    waiting: facts.filter(
      (fact) => fact.status === 'awaiting' && fact.answeredAfter === undefined,
    ).length,
    completed: count('completed'),
    absent: count('no_show'),
    priceAnswers: prices.length,
    priceDiffered: prices.filter((matched) => !matched).length,
    typicalMinutes:
      waits.length > 0 ? Math.round(middleOf(waits) / 60_000) : null,
  };
}
