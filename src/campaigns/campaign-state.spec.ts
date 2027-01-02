import { campaignState } from './campaign-state.js';

describe('campaignState', () => {
  const today = '2027-01-02';
  const open = { startDay: today, endDay: null, stoppedAt: null };

  it.each([
    [open, 'running'],
    [{ ...open, endDay: today }, 'running'],
    [{ ...open, startDay: '2027-01-03' }, 'coming'],
    [{ ...open, startDay: '2026-12-01', endDay: '2027-01-01' }, 'ended'],
    [{ ...open, stoppedAt: new Date() }, 'ended'],
  ])('%j is %s', (campaign, state) => {
    expect(campaignState(campaign, today)).toBe(state);
  });
});
