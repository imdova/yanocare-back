import { freeDays, isFree } from './free-slots.js';

describe('freeDays', () => {
  // Friday 1 January 2027, noon in Cairo.
  const now = new Date('2027-01-01T10:00:00Z');
  const schedule = {
    hours: [
      { day: 5, from: '12:00', to: '14:00' },
      { day: 6, from: '17:00', to: '18:10' },
    ],
    minutesPerVisit: 30,
    daysOff: [],
  };
  const times = (day: { times: Date[] }) =>
    day.times.map((time) => time.toISOString().slice(11, 16));

  it('leaves out the next hour and a visit that would end late', () => {
    const [friday, saturday, sunday] = freeDays(
      schedule,
      new Set(),
      '2027-01-01',
      3,
      now,
    );
    expect(times(friday)).toEqual(['11:00', '11:30']);
    expect(times(saturday)).toEqual(['15:00', '15:30']);
    expect(sunday.times).toEqual([]);
  });

  it('leaves out taken times and days off', () => {
    const taken = new Set([Date.parse('2027-01-02T15:00:00Z')]);
    const [saturday] = freeDays(schedule, taken, '2027-01-02', 1, now);
    expect(times(saturday)).toEqual(['15:30']);
    const off = { ...schedule, daysOff: ['2027-01-02'] };
    expect(freeDays(off, taken, '2027-01-02', 1, now)[0].times).toEqual([]);
  });

  it('accepts only times from the schedule', () => {
    const open = {
      ...schedule,
      hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({
        day,
        from: '10:00',
        to: '12:00',
      })),
    };
    const day = freeDays(open, new Set(), '2027-06-01', 1)[0];
    expect(isFree(open, new Set(), day.times[0])).toBe(true);
    expect(isFree(open, new Set([+day.times[0]]), day.times[0])).toBe(false);
    expect(isFree(open, new Set(), new Date(+day.times[0] + 1000))).toBe(false);
  });
});
