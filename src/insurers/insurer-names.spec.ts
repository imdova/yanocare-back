import { expect, it } from 'vitest';
import { eachInsurerOnce, isSameInsurer } from './insurer-names.js';

it('reads two spellings as one company', () => {
  expect(isSameInsurer('شركة التأمين', 'شركه التامين')).toBe(true);
  expect(isSameInsurer('First Care', 'first  care')).toBe(true);
  expect(isSameInsurer('First Care', 'Second Care')).toBe(false);
});

it('keeps each company once, as it was written first', () =>
  expect(eachInsurerOnce(['تأمين أ', 'تامين ا', 'تأمين ب'])).toEqual([
    'تأمين أ',
    'تأمين ب',
  ]));
