import { Injectable } from '@nestjs/common';
import type { UserDocument } from '../auth/user.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { PricesService } from '../prices/prices.service.js';
import type { VisitDetails } from '../prices/prices.schemas.js';
import type { ProviderType } from '../providers/provider.schema.js';
import {
  ProvidersService,
  type BranchOfProvider,
} from '../providers/providers.service.js';

export interface OwnBranch {
  id: string;
  name: LocalizedText;
  /** Patients can see it. Only Yano Care opens a branch. */
  isOpen: boolean;
  hours: VisitDetails['hours'] | null;
  /** Whole piastres. */
  homeCollectionFee: number | null;
  insurers: string[];
  prices: { count: number; checkedAt: Date } | null;
}

export interface OwnPlace {
  name: LocalizedText;
  type: ProviderType;
  branches: OwnBranch[];
}

/** What a manager may see and change: their own branches, and nothing else. */
@Injectable()
export class OwnPlaceService {
  constructor(
    private readonly providers: ProvidersService,
    private readonly prices: PricesService,
  ) {}

  async get({ branchIds }: UserDocument): Promise<OwnPlace> {
    const [places, summaries] = await Promise.all([
      this.providers.listBranches({ _id: { $in: branchIds } }),
      this.prices.summaries(),
    ]);
    if (places.length === 0) throw new ApiException('place_not_found');
    const { provider } = places[0];
    return {
      name: { ar: provider.nameAr, en: provider.nameEn },
      type: provider.type,
      // The oldest branch is usually the main one.
      branches: places.toReversed().map(({ branch }) => ({
        id: branch._id.toString(),
        name: { ar: branch.nameAr, en: branch.nameEn },
        isOpen: branch.verified,
        hours: branch.hours ?? null,
        homeCollectionFee: branch.homeCollectionFee ?? null,
        insurers: branch.insurers,
        prices: summaries.get(branch._id.toString()) ?? null,
      })),
    };
  }

  /** Another place's branch looks the same as one that does not exist. */
  async require(
    { branchIds }: UserDocument,
    branchId: string,
  ): Promise<BranchOfProvider> {
    const isOwn = branchIds.some((id) => id.equals(branchId));
    const [found] = isOwn
      ? await this.providers.listBranches({ _id: branchId })
      : [];
    if (!found) throw new ApiException('branch_not_found');
    return found;
  }

  async setVisits(
    manager: UserDocument,
    branchId: string,
    { hours, homeCollectionFee, insurers }: VisitDetails,
  ): Promise<void> {
    const { provider } = await this.require(manager, branchId);
    await this.providers.setVisitDetails(branchId, {
      hours,
      insurers,
      // Only labs visit homes.
      homeCollectionFee:
        provider.type === 'lab' ? (homeCollectionFee ?? undefined) : undefined,
    });
  }
}
