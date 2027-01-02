import { limitsFrom } from './deadlines.js';
import { deadlineOf, type WorkingTime } from './working-time.js';

describe('deadlineOf', () => {
  const limits = limitsFrom({});
  // Saturday 2 January 2027. Cairo is two hours ahead.
  const at = (time: string, day = '02') => new Date(`2027-01-${day}T${time}Z`);
  const week: WorkingTime = {
    // Every day but Friday, from 9 to 5.
    hours: [0, 1, 2, 3, 4, 6].map((day) => ({
      day,
      from: '09:00',
      to: '17:00',
    })),
    daysOff: [],
  };

  it('counts every hour until the team chooses its own', () => {
    const always = { hours: [], daysOff: [] };
    expect(deadlineOf('request', at('22:00'), limits, always)).toEqual(
      at('23:30'),
    );
  });

  it('counts hours only while the team works', () => {
    expect(deadlineOf('request', at('08:00'), limits, week)).toEqual(
      at('09:30'),
    );
    // Half an hour before closing, and one more the next morning.
    expect(deadlineOf('request', at('14:30'), limits, week)).toEqual(
      at('08:00', '03'),
    );
    // At night it starts to count in the morning.
    expect(deadlineOf('order', at('23:00'), limits, week)).toEqual(
      at('08:00', '03'),
    );
  });

  it('moves a day that ends while the team is closed to the opening', () => {
    // Thursday at noon, and Friday is closed.
    expect(deadlineOf('message', at('10:00', '07'), limits, week)).toEqual(
      at('07:00', '09'),
    );
    expect(deadlineOf('message', at('10:00'), limits, week)).toEqual(
      at('10:00', '03'),
    );
  });

  it('skips days off', () => {
    const holiday = { ...week, daysOff: ['2027-01-03', '2027-01-04'] };
    expect(deadlineOf('order', at('15:00'), limits, holiday)).toEqual(
      at('08:00', '05'),
    );
  });

  it('takes the limit that the team chose', () => {
    const quick = limitsFrom({ request: 0.5 });
    expect(deadlineOf('request', at('08:00'), quick, week)).toEqual(
      at('08:30'),
    );
  });
});
