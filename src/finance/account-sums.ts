import type { AccountEntry } from './account-entry.schema.js';
import type { CommissionLine } from './commission-line.schema.js';

/** One place in one month, in whole piastres. */
export interface AccountSums {
  /** What was left from the months before. Below zero, we owe the place. */
  opening: number;
  commission: number;
  adjustments: number;
  paid: number;
  balance: number;
  /** The part of the balance that is from the months before. */
  overdue: number;
  /** Commission that waits for a dispute. It is not in the balance. */
  paused: number;
  visits: number;
  /** Visits with no commission yet, because there is no contract. */
  unrated: number;
}

type Line = Pick<CommissionLine, 'amount' | 'status'>;
type Entry = Pick<AccountEntry, 'kind' | 'amount' | 'voidedAt'>;

const sum = (amounts: number[]) =>
  amounts.reduce((total, amount) => total + amount, 0);

/** `opening` is everything before the month. The rest is the month itself. */
export function accountSums(
  opening: number,
  lines: Line[],
  entries: Entry[],
): AccountSums {
  const amountOf = (status: Line['status']) =>
    sum(
      lines
        .filter((line) => line.status === status)
        .map(({ amount }) => amount ?? 0),
    );
  const entered = (kind: Entry['kind']) =>
    sum(
      entries
        .filter((entry) => entry.kind === kind && !entry.voidedAt)
        .map(({ amount }) => amount),
    );
  const commission = amountOf('due');
  const credit = entered('credit');
  const adjustments = entered('charge') - credit;
  const paid = entered('payment');
  return {
    opening,
    commission,
    adjustments,
    paid,
    balance: opening + commission + adjustments - paid,
    // Money pays for the oldest visits first.
    overdue: Math.max(0, opening - credit - paid),
    paused: amountOf('paused'),
    visits: lines.filter(({ status }) => status !== 'cancelled').length,
    unrated: lines.filter(
      ({ amount, status }) => amount === null && status !== 'cancelled',
    ).length,
  };
}
