import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CommissionsService } from '../finance/commissions.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  AdvertNumbersService,
  type Brought,
} from '../reports/advert-numbers.service.js';
import { summarise, type Summary } from '../reports/summarise.js';
import { cairoDate } from '../shared/cairo-date.js';
import { campaignState, type CampaignState } from './campaign-state.js';
import { Campaign, type CampaignDocument } from './campaign.schema.js';
import type { AddCampaign, SaveCampaign } from './campaigns.schemas.js';

export interface CampaignRow extends Pick<
  Campaign,
  | 'name'
  | 'channel'
  | 'page'
  | 'tracking'
  | 'startDay'
  | 'endDay'
  | 'budget'
  | 'spent'
> {
  id: string;
  state: CampaignState;
  spentAt: string | null;
  /** How far the requests from its link went. */
  numbers: Summary;
}

export interface CampaignList {
  campaigns: CampaignRow[];
  /** Links that brought requests, and that nobody wrote here. */
  unregistered: (Brought & { tracking: string })[];
  /** Patients who came by themselves. */
  direct: Brought;
}

export interface CampaignFile extends CampaignRow {
  areas: (Brought & { area: LocalizedText })[];
  /** Commission of its visits in whole piastres. For administrators only. */
  earned: number | null;
}

/** Adverts that the team runs, and the requests that each link brought. */
@Injectable()
export class CampaignsService {
  constructor(
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    private readonly adverts: AdvertNumbersService,
    private readonly commissions: CommissionsService,
  ) {}

  async list(): Promise<CampaignList> {
    const [campaigns, { byLink, direct }] = await Promise.all([
      this.campaigns.find().sort({ startDay: -1, _id: -1 }),
      this.adverts.all(),
    ]);
    const known = new Set(campaigns.map(({ tracking }) => tracking));
    return {
      campaigns: campaigns.map((campaign) =>
        toRow(campaign, summarise(byLink.get(campaign.tracking) ?? [])),
      ),
      unregistered: [...byLink]
        .filter(([tracking]) => !known.has(tracking))
        .map(([tracking, facts]) => {
          const { requests, completed } = summarise(facts);
          return { tracking, requests, completed };
        })
        .sort((a, b) => b.requests - a.requests),
      direct,
    };
  }

  async get(id: string, maySeeCommission: boolean): Promise<CampaignFile> {
    const campaign = await this.find(id);
    const { facts, areas } = await this.adverts.of(campaign.tracking);
    return {
      ...toRow(campaign, summarise(facts)),
      areas,
      earned: maySeeCommission
        ? await this.commissions.earnedOn(
            facts.flatMap(({ bookingIds }) => bookingIds),
          )
        : null,
    };
  }

  /** Returns its id. The same form sent twice is saved once. */
  async add({ tracking, ...input }: AddCampaign): Promise<string> {
    const { submissionId } = input;
    const sent = await this.campaigns.findOne({ submissionId });
    if (sent) return sent._id.toString();
    if (tracking && (await this.campaigns.exists({ tracking }))) {
      throw new ApiException('campaign_exists');
    }
    const campaign = await this.campaigns.create({
      ...input,
      tracking:
        tracking ?? `${input.channel} / yc-${randomBytes(3).toString('hex')}`,
    });
    return campaign._id.toString();
  }

  async save(id: string, input: SaveCampaign): Promise<void> {
    await this.change(id, { ...input });
  }

  async setSpent(id: string, spent: number): Promise<void> {
    await this.change(id, { spent, spentAt: new Date() });
  }

  /** Only here. The advert itself is stopped on its platform. */
  async stop(id: string): Promise<void> {
    await this.change(id, { stoppedAt: new Date() });
  }

  async resume(id: string): Promise<void> {
    await this.change(id, { stoppedAt: null });
  }

  private async change(id: string, changes: Partial<Campaign>): Promise<void> {
    const { matchedCount } = await this.campaigns.updateOne(
      { _id: id },
      { $set: changes },
    );
    if (matchedCount === 0) throw new ApiException('not_found');
  }

  private async find(id: string): Promise<CampaignDocument> {
    const campaign = await this.campaigns.findById(id);
    if (!campaign) throw new ApiException('not_found');
    return campaign;
  }
}

function toRow(campaign: CampaignDocument, numbers: Summary): CampaignRow {
  const { name, channel, page, tracking, startDay, endDay, budget, spent } =
    campaign;
  return {
    id: campaign._id.toString(),
    name,
    channel,
    page,
    tracking,
    startDay,
    endDay,
    budget,
    spent,
    spentAt: campaign.spentAt?.toISOString() ?? null,
    state: campaignState(campaign, cairoDate(new Date())),
    numbers,
  };
}
