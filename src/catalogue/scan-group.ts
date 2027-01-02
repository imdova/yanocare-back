import type { CatalogueItem } from './catalogue-item.schema.js';

export const scanGroups = ['mri', 'ct', 'ultrasound', 'xray', 'other'] as const;
export type ScanGroup = (typeof scanGroups)[number];

const words: [ScanGroup, RegExp][] = [
  ['mri', /\bMRI\b/i],
  ['ct', /\bCT\b/i],
  ['ultrasound', /ultrasound|doppler|echo/i],
  ['xray', /x-?ray/i],
];

/** From the English name, which always says the kind of machine. */
export const scanGroupOf = (nameEn: string): ScanGroup =>
  words.find(([, pattern]) => pattern.test(nameEn))?.[0] ?? 'other';

/** MRI and CT may need contrast, unless the name already settles it. */
export const needsContrastAnswer = ({
  kind,
  nameEn,
}: Pick<CatalogueItem, 'kind' | 'nameEn'>): boolean =>
  kind === 'scan' &&
  ['mri', 'ct'].includes(scanGroupOf(nameEn)) &&
  !/contrast/i.test(nameEn);
