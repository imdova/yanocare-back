import { Types } from 'mongoose';
import type { PaperKind, Provider } from '../providers/provider.schema.js';
import { placeSteps } from './place-steps.js';

const today = '2027-01-02';
const paper = (kind: PaperKind) => ({
  _id: new Types.ObjectId(),
  kind,
  name: 'file.pdf',
  addedAt: new Date(),
  fileKey: 'x',
  type: 'application/pdf',
  size: 1,
});
const complete = {
  nameAr: 'معمل',
  nameEn: 'Lab',
  type: 'lab',
  licenceNumber: '123',
  licenceEndsOn: '2027-06-01',
  taxNumber: '123456789',
  contact: { name: 'منى', job: 'مديرة', mobile: '+201012345678' },
  contractFrom: '2027-01-01',
  papers: [paper('licence'), paper('tax_card'), paper('contract')],
} satisfies Provider;
const branch = { hasHours: true, hasPrices: true };
const missing = (...args: Parameters<typeof placeSteps>) =>
  placeSteps(...args)
    .filter(({ done }) => !done)
    .map(({ key }) => key);

describe('what a place still needs', () => {
  it('needs nothing more when everything is there', () => {
    expect(missing(complete, [branch], 1000, today)).toEqual([]);
  });

  it('does not count a licence that ended, or one without a photo', () => {
    const ended = { ...complete, licenceEndsOn: '2027-01-01' };
    expect(missing(ended, [branch], 1000, today)).toEqual(['licence']);
    const unseen = { ...complete, papers: complete.papers.slice(1) };
    expect(missing(unseen, [branch], 1000, today)).toEqual(['licence']);
  });

  it('asks for a commission, and for hours and prices in every branch', () => {
    const second = { hasHours: false, hasPrices: false };
    expect(missing(complete, [branch, second], null, today)).toEqual([
      'contract',
      'hours',
      'prices',
    ]);
    expect(missing(complete, [], 1000, today)).toEqual([
      'branch',
      'hours',
      'prices',
    ]);
  });

  it('asks a pharmacy for no price list', () => {
    const steps = placeSteps(
      { ...complete, type: 'pharmacy' },
      [{ hasHours: true, hasPrices: false }],
      1000,
      today,
    );
    expect(steps).toHaveLength(6);
    expect(steps.every(({ done }) => done)).toBe(true);
  });
});
