import { expect, it } from 'vitest';
import type { Visit } from '../visits/visit.schema.js';
import { answersFor, questionsFor } from './ask-safety.js';
import type { SafetyGroup } from './safety-question-set.schema.js';

const question = (id: string, group: SafetyGroup, text = id) => ({
  id,
  group,
  textAr: text,
  textEn: text,
});
const set = {
  version: 3,
  questions: [
    question('metal', 'mri'),
    question('pregnant-mri', 'mri', 'pregnant'),
    question('pregnant-ct', 'ct', 'pregnant'),
    question('kidney', 'contrast'),
  ],
};
const visit = (
  lines: object[],
  providerType: 'lab' | 'scan_centre' = 'scan_centre',
) => ({ providerType, lines }) as unknown as Visit;
const mri = { nameEn: 'Knee MRI', price: 1 };
const ct = { nameEn: 'Brain CT', price: 1 };
const asked = (...visits: Visit[]) =>
  questionsFor(visits, set).map(({ id }) => id);

it('asks only about the scans in the offer', () => {
  expect(asked(visit([mri]))).toEqual(['metal', 'pregnant-mri']);
  expect(asked(visit([{ ...ct, contrast: 'with' }]))).toEqual([
    'pregnant-ct',
    'kidney',
  ]);
  expect(asked(visit([{ nameEn: 'Chest X-ray', price: 1 }]))).toEqual([]);
  expect(asked(visit([{ nameEn: 'CBC', price: 1 }], 'lab'))).toEqual([]);
  expect(asked(visit([{ ...mri, price: undefined }]))).toEqual([]);
});

it('asks one sentence once, and gives the answer to each centre', () => {
  const offer = [visit([mri]), visit([ct])];
  expect(asked(...offer)).toEqual(['metal', 'pregnant-mri']);
  const replies = new Map([
    ['metal', 'no'],
    ['pregnant-mri', 'unsure'],
  ] as const);
  expect(answersFor(offer[1], offer, set, replies)).toEqual({
    version: 3,
    answers: [{ textAr: 'pregnant', textEn: 'pregnant', reply: 'unsure' }],
  });
});

it('tells a missing answer from a visit without questions', () => {
  const offer = [visit([mri])];
  expect(answersFor(offer[0], offer, set, new Map())).toBe('missing');
  const lab = visit([{ nameEn: 'CBC', price: 1 }], 'lab');
  expect(answersFor(lab, [lab], set, new Map())).toBeNull();
});
