import { expect, it } from 'vitest';
import { needsContrastAnswer, scanGroupOf } from './scan-group.js';

it.each([
  ['Knee MRI', 'mri', true],
  ['CT urinary tract without contrast', 'ct', false],
  ['Brain CT', 'ct', true],
  ['Echocardiogram', 'ultrasound', false],
  ['Leg vein Doppler', 'ultrasound', false],
  ['Chest X-ray', 'xray', false],
  ['Mammogram', 'other', false],
])('reads %s as %s', (nameEn, group, asks) => {
  expect(scanGroupOf(nameEn)).toBe(group);
  expect(needsContrastAnswer({ kind: 'scan', nameEn })).toBe(asks);
});

it('never asks about a lab test', () =>
  expect(needsContrastAnswer({ kind: 'test', nameEn: 'CT value' })).toBe(
    false,
  ));
