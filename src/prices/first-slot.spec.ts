import { firstSlot } from './first-slot.js';

describe('firstSlot', () => {
  // Friday 1 January 2027. Cairo is two hours ahead of UTC in winter.
  const at = (time: string) => new Date(`2027-01-01T${time}:00Z`);
  const hours = { opensAt: '09:00', closesAt: '21:00', closedDays: [] };

  it('gives three hours of notice, on a half hour', () => {
    expect(firstSlot(hours, undefined, at('10:10'))).toEqual(at('13:30'));
  });
  it('moves to the next morning when the day is nearly over', () => {
    expect(firstSlot(hours, undefined, at('16:00'))).toEqual(
      new Date('2027-01-02T07:00:00Z'),
    );
  });
  it('skips closed days', () => {
    expect(
      firstSlot({ ...hours, closedDays: [5] }, undefined, at('05:00')),
    ).toEqual(new Date('2027-01-02T07:00:00Z'));
  });
  it('starts from the day the patient asked for', () => {
    expect(firstSlot(hours, '2027-01-05', at('10:00'))).toEqual(
      new Date('2027-01-05T07:00:00Z'),
    );
  });
  it('knows when a place never opens', () => {
    const closedDays = [0, 1, 2, 3, 4, 5, 6];
    expect(
      firstSlot({ ...hours, closedDays }, undefined, at('10:00')),
    ).toBeNull();
  });
});
