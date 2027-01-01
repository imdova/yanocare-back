import { requestStatusFrom } from './booking-status.js';

describe('requestStatusFrom', () => {
  it.each([
    [['confirmed', 'awaiting'], 'accepted'],
    [['completed', 'confirmed'], 'confirmed'],
    [['completed', 'completed'], 'completed'],
    [['completed', 'no_show'], 'no_show'],
    [['completed', 'cancelled'], 'completed'],
    [['declined', 'cancelled'], null],
  ] as const)('%s shows as %s', (bookings, expected) => {
    expect(requestStatusFrom([...bookings])).toBe(expected);
  });
});
