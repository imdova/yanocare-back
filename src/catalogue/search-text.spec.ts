import { matchRank, normalizeSearchText } from './search-text.js';

describe('normalizeSearchText', () => {
  it.each([
    ['صورة دم', 'صوره دم'],
    ['أشعّة', 'اشعه'],
    ['  Vitamin-D  ', 'vitamin d'],
    ['HbA1c', 'hba1c'],
    ['...', ''],
  ])('turns "%s" into "%s"', (input, expected) => {
    expect(normalizeSearchText(input)).toBe(expected);
  });
});

describe('matchRank', () => {
  const terms = ['knee mri', 'رنين علي الركبه'];

  it('prefers an exact match, then a beginning, then words in any order', () => {
    expect(matchRank(terms, 'knee mri')).toBe(0);
    expect(matchRank(terms, 'رنين')).toBe(1);
    expect(matchRank(terms, 'ركبه رنين')).toBe(2);
    expect(matchRank(terms, 'brain')).toBeNull();
  });
});
