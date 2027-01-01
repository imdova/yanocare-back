import { isBookableDate } from './preferred-date.js';

describe('isBookableDate', () => {
  // 23:30 UTC on 1 January is already 2 January in Cairo.
  const now = new Date('2027-01-01T23:30:00Z');

  it.each([
    ['2027-01-01', false],
    ['2027-01-02', true],
    ['2027-03-03', true],
    ['2027-03-04', false],
  ])('%s is %s', (date, expected) => {
    expect(isBookableDate(date, now)).toBe(expected);
  });
});
