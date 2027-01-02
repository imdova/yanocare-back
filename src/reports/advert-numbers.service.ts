import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import {
  RequestFactsService,
  type DatedFacts,
} from './request-facts.service.js';
import { summarise } from './summarise.js';

export interface Brought {
  requests: number;
  completed: number;
}

/** Requests by the link of the advert that brought them. */
@Injectable()
export class AdvertNumbersService {
  constructor(
    @InjectModel(LabScanRequest.name)
    private readonly requests: Model<LabScanRequest>,
    private readonly facts: RequestFactsService,
    private readonly areas: AreasService,
  ) {}

  /** Every link, and the patients who came by themselves. */
  async all(): Promise<{
    byLink: Map<string, DatedFacts[]>;
    direct: Brought;
  }> {
    const byThemselves = { campaign: { $exists: false } };
    const [facts, requests, completed] = await Promise.all([
      this.facts.find({ campaign: { $exists: true } }),
      this.requests.countDocuments(byThemselves),
      this.requests.countDocuments({ ...byThemselves, status: 'completed' }),
    ]);
    const byLink = new Map<string, DatedFacts[]>();
    for (const fact of facts) {
      const link = fact.campaign ?? '';
      byLink.set(link, [...(byLink.get(link) ?? []), fact]);
    }
    return { byLink, direct: { requests, completed } };
  }

  /** One link, with the areas of its requests. */
  async of(campaign: string): Promise<{
    facts: DatedFacts[];
    areas: (Brought & { area: LocalizedText })[];
  }> {
    const [facts, names] = await Promise.all([
      this.facts.find({ campaign }),
      this.areas.allNamesById(),
    ]);
    const areas = [...names]
      .map(([id, area]) => {
        const { requests, completed } = summarise(
          facts.filter((fact) => fact.area === id),
        );
        return { area, requests, completed };
      })
      .filter(({ requests }) => requests > 0)
      .sort((a, b) => b.requests - a.requests);
    return { facts, areas };
  }
}
