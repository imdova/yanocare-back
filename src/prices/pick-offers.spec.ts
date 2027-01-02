import { pickOffers, type Candidate } from './pick-offers.js';

const place = (
  branchId: string,
  total: number,
  slotAt: number,
  distanceKm: number,
): Candidate => ({ branchId, total, slotAt, distanceKm });
const ids = (offers: Candidate[][]) =>
  offers.map((offer) => offer.map(({ branchId }) => branchId).join('+'));

describe('pickOffers', () => {
  const near = place('near', 300, 30, 1);
  const cheap = place('cheap', 100, 20, 9);
  const soon = place('soon', 200, 10, 5);

  it('offers the nearest, the cheapest and the earliest', () => {
    expect(ids(pickOffers([[soon, cheap, near]]))).toEqual([
      'near',
      'cheap',
      'soon',
    ]);
  });
  it('joins a lab and a scan centre, and never repeats an offer', () => {
    expect(ids(pickOffers([[near, cheap], [soon]]))).toEqual([
      'near+soon',
      'cheap+soon',
    ]);
  });
  it('puts the place the patient asked for first, and keeps to three', () => {
    const wanted = place('wanted', 250, 25, 6);
    const all = [soon, cheap, near, wanted];
    expect(ids(pickOffers([all], 'wanted'))).toEqual([
      'wanted',
      'near',
      'cheap',
    ]);
    expect(ids(pickOffers([all], 'cheap'))).toEqual(['cheap', 'near', 'soon']);
    expect(ids(pickOffers([[near], [soon, wanted]], 'wanted'))).toEqual([
      'near+wanted',
      'near+soon',
    ]);
    expect(ids(pickOffers([[near, cheap]], 'closed'))).toEqual([
      'near',
      'cheap',
    ]);
  });
  it('offers nothing when one kind has no place', () => {
    expect(pickOffers([[near], []])).toEqual([]);
    expect(pickOffers([])).toEqual([]);
  });
});
