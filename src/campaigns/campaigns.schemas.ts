import { z } from 'zod';
import { channels, landingPages } from './campaign.schema.js';

const piastres = z.int().max(10_000_000_000);

const details = z.strictObject({
  name: z.string().trim().min(3).max(80),
  channel: z.enum(channels),
  page: z.enum(landingPages),
  startDay: z.iso.date(),
  endDay: z.iso.date().nullable(),
  /** Whole piastres. */
  budget: piastres.min(1).nullable(),
});

const endsAfterStart = ({
  startDay,
  endDay,
}: {
  startDay: string;
  endDay: string | null;
}) => !endDay || endDay >= startDay;

export const saveCampaignSchema = details.refine(endsAfterStart, {
  path: ['endDay'],
});
export type SaveCampaign = z.infer<typeof saveCampaignSchema>;

export const addCampaignSchema = details
  .extend({
    submissionId: z.uuid(),
    /** For a link that already brought requests before it was written here. */
    tracking: z
      .string()
      .regex(/^[\p{L}\p{N} ._/-]{1,120}$/u)
      .optional(),
  })
  .refine(endsAfterStart, { path: ['endDay'] });
export type AddCampaign = z.infer<typeof addCampaignSchema>;

/** All that was spent until now, in whole piastres. */
export const setSpentSchema = z.strictObject({ spent: piastres.min(0) });
export type SetSpent = z.infer<typeof setSpentSchema>;
