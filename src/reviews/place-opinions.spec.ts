import { placeOpinions, type Opinion } from './place-opinions.js';

const now = Date.parse('2027-01-31T10:00:00Z');
const day = 24 * 60 * 60_000;
const said = (
  place: string,
  rating: number | undefined,
  daysAgo: number,
  priceMatched?: boolean,
): Opinion => ({
  place,
  kind: 'lab',
  name: { ar: place, en: place },
  branch: null,
  rating,
  at: rating ? new Date(now - daysAgo * day) : undefined,
  priceMatched,
});

describe('what patients think of each place', () => {
  it('puts the lowest average first and counts each rating', () => {
    const places = placeOpinions(
      [
        said('good', 5, 1, true),
        said('bad', 1, 1, false),
        said('bad', 4, 2, true),
        said('bad', undefined, 0, true),
        said('silent', undefined, 0, true),
      ],
      now,
    );
    expect(places.map(({ place }) => place)).toEqual(['bad', 'good']);
    expect(places[0]).toMatchObject({
      average: 2.5,
      count: 2,
      split: [1, 0, 0, 1, 0],
      priceMatched: 67,
      trend: null,
    });
  });

  it('sees a change only with enough ratings on both sides', () => {
    const before = [60, 50, 40].map((days) => said('lab', 5, days));
    const after = [3, 2, 1].map((days) => said('lab', 3, days));
    expect(placeOpinions([...before, ...after], now)[0].trend).toBe('worse');
    expect(placeOpinions([...before, ...after.slice(1)], now)[0].trend).toBe(
      null,
    );
  });
});
