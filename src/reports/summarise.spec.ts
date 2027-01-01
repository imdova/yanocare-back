import { summarise, type RequestFacts } from './summarise.js';

const fact = (changes: Partial<RequestFacts>): RequestFacts => ({
  area: 'maadi',
  sentAt: 0,
  isCovered: false,
  isConfirmed: false,
  isCompleted: false,
  priceAnswers: [],
  ...changes,
});

describe('summarise', () => {
  it('counts each step and the typical wait', () => {
    const minute = 60_000;
    expect(
      summarise([
        fact({ offeredAt: 10 * minute, isCovered: true, isConfirmed: true }),
        fact({ offeredAt: 90 * minute, priceAnswers: [true, false] }),
        fact({ offeredAt: 20 * minute }),
        fact({}),
      ]),
    ).toEqual({
      requests: 4,
      offered: 3,
      covered: 1,
      confirmed: 1,
      completed: 0,
      priceAnswers: 2,
      priceMatched: 1,
      typicalMinutes: 20,
    });
  });
  it('has no typical wait without offers', () => {
    expect(summarise([]).typicalMinutes).toBeNull();
  });
});
