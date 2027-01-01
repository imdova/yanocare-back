import { tagOffers } from './compare-offers.js';

describe('tagOffers', () => {
  it('names what each offer is best at', () => {
    expect(
      tagOffers([
        { total: 275_000, availableItems: 3, earliestAt: 20, distanceKm: 1.2 },
        { total: 250_000, availableItems: 3, earliestAt: 30, distanceKm: 4.6 },
        { total: 260_000, availableItems: 3, earliestAt: 10, distanceKm: 3.1 },
      ]),
    ).toEqual([['nearest'], ['cheapest'], ['earliest']]);
  });

  it('never calls an offer with missing items the cheapest', () => {
    const [partial, complete] = tagOffers([
      { total: 178_000, availableItems: 2, earliestAt: 20, distanceKm: 4 },
      { total: 260_000, availableItems: 3, earliestAt: 10, distanceKm: 3 },
    ]);
    expect(partial).toEqual([]);
    expect(complete).toEqual(['nearest', 'cheapest', 'earliest']);
  });
});
