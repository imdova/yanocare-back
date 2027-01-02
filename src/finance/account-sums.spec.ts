import { accountSums } from './account-sums.js';

const line = (amount: number | null, status = 'due') =>
  ({ amount, status }) as Parameters<typeof accountSums>[1][number];
const entry = (kind: string, amount: number, voidedAt: Date | null = null) =>
  ({ kind, amount, voidedAt }) as Parameters<typeof accountSums>[2][number];

it('adds up a month', () => {
  expect(
    accountSums(
      50_000,
      [line(15_000), line(8_500), line(9_000, 'paused'), line(1, 'cancelled')],
      [
        entry('payment', 40_000),
        entry('payment', 99_000, new Date()),
        entry('charge', 2_000),
        entry('credit', 500),
      ],
    ),
  ).toEqual({
    opening: 50_000,
    commission: 23_500,
    adjustments: 1_500,
    paid: 40_000,
    balance: 35_000,
    overdue: 9_500,
    paused: 9_000,
    visits: 3,
    unrated: 0,
  });
});

it('keeps a credit when the place paid too much', () => {
  const sums = accountSums(0, [line(10_000)], [entry('payment', 12_000)]);
  expect(sums).toMatchObject({ balance: -2_000, overdue: 0 });
});

it('counts visits that wait for a contract', () => {
  expect(accountSums(0, [line(null)], [])).toMatchObject({
    visits: 1,
    unrated: 1,
    commission: 0,
  });
});
