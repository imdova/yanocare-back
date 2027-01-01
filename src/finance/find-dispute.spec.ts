import { commissionOn } from './commission-line.schema.js';
import { findDispute } from './find-dispute.js';

describe('findDispute', () => {
  const yes = { visited: true, priceMatched: true };
  it.each([
    ['completed', undefined, null],
    ['completed', yes, null],
    ['completed', { visited: true, priceMatched: false }, 'price'],
    ['completed', { visited: false }, 'not_visited'],
    ['no_show', { visited: false }, null],
    ['no_show', yes, 'visited'],
    ['confirmed', yes, null],
  ])('%s and %o gives %s', (status, feedback, reason) => {
    expect(findDispute({ status, feedback })).toBe(reason);
  });
});

it('takes EGP 150 from EGP 1,500 at 10%', () => {
  expect(commissionOn(150_000, 1000)).toBe(15_000);
});
