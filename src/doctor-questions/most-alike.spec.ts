import { mostAlike } from './most-alike.js';

const texts = [
  'المشي بعد الاكل',
  'الصيام قبل التحليل والميه',
  'الصيام في رمضان',
].map((searchText) => ({ searchText }));

it('puts what shares the most words first', () => {
  expect(mostAlike('الصيام والتحليل التحليل', texts, 3)).toEqual([
    texts[1],
    texts[2],
  ]);
});

it('finds nothing in short words', () => {
  expect(mostAlike('بعد في قبل', texts, 3)).toEqual([]);
});
