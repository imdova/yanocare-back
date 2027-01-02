import { isIn, periodOf } from './period.js';

describe('periodOf', () => {
  // 1 January, 1:30 in Cairo, and still December in London.
  const now = new Date('2026-12-31T23:30:00Z');

  it('ends with today in Cairo and compares with the days before', () => {
    const { from, until, previous, bars } = periodOf(7, now);
    expect(from.toISOString()).toBe('2026-12-25T22:00:00.000Z');
    expect(isIn({ from, until }, now)).toBe(true);
    expect(previous.until).toEqual(from);
    expect(+from - +previous.from).toBe(+until - +from);
    expect(bars.at(-1)).toMatchObject({
      first: '2027-01-01',
      last: '2027-01-01',
    });
  });

  it.each([7, 30, 90] as const)('covers all %i days with bars', (days) => {
    const { from, until, bars } = periodOf(days, now);
    expect(bars[0].from).toEqual(from);
    expect(bars.at(-1)?.until).toEqual(until);
    bars
      .slice(1)
      .forEach((bar, index) => expect(bar.from).toEqual(bars[index].until));
  });
});
