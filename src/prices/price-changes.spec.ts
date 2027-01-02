import { Types } from 'mongoose';
import { toMoves } from './price-changes.js';

const branchId = new Types.ObjectId();
const ali = new Types.ObjectId();
const mona = new Types.ObjectId();
const at = (day: number) => new Date(Date.UTC(2027, 0, day));
const row = (
  price: number,
  from: number,
  to: number | null,
  closedBy?: Types.ObjectId,
) => ({
  branchId,
  slug: 'cbc',
  price,
  validFrom: at(from),
  validTo: to === null ? null : at(to),
  savedBy: ali,
  closedBy,
});

describe('toMoves', () => {
  it('joins the end of one price with the start of the next', () => {
    const first = row(200, 1, 2, ali);
    const second = row(250, 2, null);
    expect(toMoves([first, second], [first])).toMatchObject([
      { from: 200, to: 250, at: at(2), by: ali },
      { from: null, to: 200, at: at(1), by: ali },
    ]);
  });

  it('says who stopped offering an item, when it is known', () => {
    expect(toMoves([], [row(200, 1, 3, mona)])).toMatchObject([
      { from: 200, to: null, at: at(3), by: mona },
    ]);
    expect(toMoves([], [row(200, 1, 3)])[0].by).toBeNull();
  });
});
