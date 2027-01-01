import { normalizeEgyptianMobile } from './egyptian-mobile.js';

describe('normalizeEgyptianMobile', () => {
  it.each([
    '01012345678',
    '+201012345678',
    '00201012345678',
    '010 1234 5678',
    '٠١٠١٢٣٤٥٦٧٨',
    '1012345678',
  ])('accepts %s', (input) => {
    expect(normalizeEgyptianMobile(input)).toBe('+201012345678');
  });

  it.each([
    '',
    '0101234567',
    '01312345678',
    '0221234567',
    '010123456789',
    'abc',
  ])('rejects "%s"', (input) => {
    expect(normalizeEgyptianMobile(input)).toBeNull();
  });
});
