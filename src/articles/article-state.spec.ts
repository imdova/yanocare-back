import { expect, it } from 'vitest';
import type { PublishedArticle } from './article.schema.js';
import {
  gapsIn,
  needsNewReview,
  readingMinutes,
  stateOf,
} from './article-state.js';

const text = {
  title: 'عنوان',
  summary: 'ملخص',
  sections: [{ heading: 'قسم', text: 'كلام' }],
};
const whole = {
  specialty: 'internal' as const,
  ar: text,
  writerName: 'كاتب',
  writerJob: 'صيدلي',
  sources: [{ title: 'مصدر' }],
  items: [],
};

it('says what is missing before publishing', () => {
  expect(gapsIn(whole)).toEqual([]);
  expect(gapsIn({ ...whole, sources: [], writerJob: '' })).toEqual([
    'writer',
    'sources',
  ]);
  expect(gapsIn({ ...whole, en: { ...text, summary: '' } })).toEqual([
    'english',
  ]);
});

it('asks for a new review after a year', () => {
  expect(needsNewReview('2026-01-10', '2027-01-10')).toBe(false);
  expect(needsNewReview('2026-01-10', '2027-01-11')).toBe(true);
});

it('knows a draft from a change and from an old text', () => {
  const at = new Date('2027-01-01T10:00:00Z');
  const published = { at, reviewedOn: '2026-12-30' } as PublishedArticle;
  const today = '2027-01-02';
  expect(stateOf({ savedAt: at }, today)).toBe('draft');
  expect(stateOf({ savedAt: at, published }, today)).toBe('published');
  const later = new Date(+at + 1);
  expect(stateOf({ savedAt: later, published }, today)).toBe('changed');
  expect(stateOf({ savedAt: at, published }, '2028-03-01')).toBe('old');
});

it('never says zero minutes', () => {
  expect(readingMinutes(text)).toBe(1);
  const long = { heading: 'x', text: 'كلمة '.repeat(900) };
  expect(readingMinutes({ ...text, sections: [long] })).toBe(5);
});
