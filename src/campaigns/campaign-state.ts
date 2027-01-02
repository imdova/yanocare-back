import type { Campaign } from './campaign.schema.js';

export type CampaignState = 'running' | 'coming' | 'ended';

/** By the day in Cairo. Someone can also stop it earlier. */
export function campaignState(
  {
    startDay,
    endDay,
    stoppedAt,
  }: Pick<Campaign, 'startDay' | 'endDay' | 'stoppedAt'>,
  today: string,
): CampaignState {
  if (stoppedAt || (endDay && endDay < today)) return 'ended';
  return startDay > today ? 'coming' : 'running';
}
