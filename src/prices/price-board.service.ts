import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model, type QueryFilter } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { UsersService, type Actor } from '../auth/users.service.js';
import type { CatalogueKind } from '../catalogue/catalogue-item.schema.js';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { Branch } from '../providers/branch.schema.js';
import { itemKindOf, type ProviderType } from '../providers/provider.schema.js';
import {
  ProvidersService,
  type BranchOfProvider,
} from '../providers/providers.service.js';
import { BranchPrice } from './branch-price.schema.js';
import { toMoves } from './price-changes.js';
import type { VisitDetails } from './prices.schemas.js';
import {
  freshSince,
  PricesService,
  type PriceSummary,
} from './prices.service.js';

/** A lab or scan centre branch, and how complete its prices are. */
export interface PricedBranch {
  id: string;
  providerId: string;
  type: ProviderType;
  provider: LocalizedText;
  branch: LocalizedText;
  area: LocalizedText | null;
  /** Patients can see it. */
  isOpen: boolean;
  phone: string;
  /** Who answers for the place. */
  contact: { name: string; job: string; mobile: string } | null;
  hours: VisitDetails['hours'] | null;
  homeCollectionFee: number | null;
  /** Everything a place of this type could offer. */
  itemCount: number;
  prices: PriceSummary | null;
}

export interface PriceChangeEntry {
  slug: string;
  item: LocalizedText | null;
  provider: LocalizedText | null;
  branch: LocalizedText | null;
  from: number | null;
  to: number | null;
  at: Date;
  /** Missing on a removal from before this was kept. */
  by: Actor | null;
}

/** One item, and what patients can pay for it today. */
export interface ComparedItem {
  slug: string;
  kind: CatalogueKind;
  name: LocalizedText;
  places: number;
  /** `null` when no place offers it to patients today. */
  prices: { lowest: number; middle: number; highest: number } | null;
}

export interface ItemPrice {
  branchId: string;
  provider: LocalizedText;
  branch: LocalizedText;
  area: LocalizedText | null;
  price: number;
  checkedAt: Date;
  /** Why patients do not see it, if they do not. */
  hidden: 'old' | 'closed' | null;
}

export interface ItemComparison extends ComparedItem {
  /** Lowest first, hidden ones too. */
  offers: ItemPrice[];
  changes: PriceChangeEntry[];
}

const shownChanges = 100;
const itemChanges = 10;

/** What our own team sees about everybody's prices. Never shown to a place. */
@Injectable()
export class PriceBoardService {
  constructor(
    @InjectModel(BranchPrice.name)
    private readonly rows: Model<BranchPrice>,
    private readonly prices: PricesService,
    private readonly providers: ProvidersService,
    private readonly catalogue: CatalogueService,
    private readonly areas: AreasService,
    private readonly users: UsersService,
  ) {}

  async branches(filter: QueryFilter<Branch> = {}): Promise<PricedBranch[]> {
    const [places, summaries, areas, items] = await Promise.all([
      this.providers.listBranches(filter),
      this.prices.summaries(),
      this.areas.namesById(),
      this.items(),
    ]);
    return places.flatMap(({ branch, provider }) => {
      const kind = itemKindOf[provider.type];
      if (!kind) return [];
      const { contact } = provider;
      return [
        {
          id: branch._id.toString(),
          providerId: provider._id.toString(),
          type: provider.type,
          ...namesOf({ branch, provider }),
          area: areas.get(branch.areaId.toString()) ?? null,
          isOpen: branch.verified,
          phone: branch.phone,
          contact: contact
            ? { name: contact.name, job: contact.job, mobile: contact.mobile }
            : null,
          hours: branch.hours ?? null,
          homeCollectionFee: branch.homeCollectionFee ?? null,
          itemCount: items.filter((item) => item.kind === kind).length,
          prices: summaries.get(branch._id.toString()) ?? null,
        },
      ];
    });
  }

  async branch(id: string): Promise<PricedBranch> {
    const [found] = await this.branches({ _id: id });
    if (!found) throw new ApiException('branch_not_found');
    return found;
  }

  async changes(branchId: string): Promise<PriceChangeEntry[]> {
    const { id } = await this.branch(branchId);
    return this.listChanges({ branchId: new Types.ObjectId(id) }, shownChanges);
  }

  /** How many places offer each item to patients today. */
  async countPlaces(): Promise<Map<string, number>> {
    const items = await this.compare();
    return new Map(items.map(({ slug, places }) => [slug, places]));
  }

  async compare(): Promise<ComparedItem[]> {
    const items = await this.items();
    const offers = await this.offers(items.map(({ slug }) => slug));
    return items.map((item) => toCompared(item, offers.get(item.slug) ?? []));
  }

  async compareOne(slug: string): Promise<ItemComparison> {
    const item = await this.catalogue.get(slug);
    const [offers, changes] = await Promise.all([
      this.offers([slug]),
      this.listChanges({ slug }, itemChanges),
    ]);
    const list = offers.get(slug) ?? [];
    return { ...toCompared(item, list), offers: list, changes };
  }

  private async items() {
    return (
      await Promise.all([
        this.catalogue.listOrderable('test'),
        this.catalogue.listOrderable('scan'),
      ])
    ).flat();
  }

  /** Every price of today, by item, lowest first. */
  private async offers(slugs: string[]): Promise<Map<string, ItemPrice[]>> {
    const [rows, places, areas] = await Promise.all([
      this.rows
        .find({ slug: { $in: slugs }, validTo: null })
        .sort({ price: 1 })
        .lean(),
      this.places(),
      this.areas.namesById(),
    ]);
    const limit = freshSince();
    const offers = new Map<string, ItemPrice[]>();
    for (const { slug, branchId, price, checkedAt } of rows) {
      const place = places.get(branchId.toString());
      if (!place) continue;
      const offer: ItemPrice = {
        branchId: branchId.toString(),
        ...namesOf(place),
        area: areas.get(place.branch.areaId.toString()) ?? null,
        price,
        checkedAt,
        hidden: !place.branch.verified
          ? 'closed'
          : checkedAt < limit
            ? 'old'
            : null,
      };
      offers.set(slug, [...(offers.get(slug) ?? []), offer]);
    }
    return offers;
  }

  private async listChanges(
    filter: QueryFilter<BranchPrice>,
    count: number,
  ): Promise<PriceChangeEntry[]> {
    // The same full order on both sides, so no change is cut in half.
    const latest = (field: 'validFrom' | 'validTo') =>
      this.rows
        .find({ ...filter, [field]: { $ne: null } })
        .sort({ [field]: -1, branchId: 1, slug: 1 })
        .limit(count)
        .lean();
    const [opened, closed, places, items] = await Promise.all([
      latest('validFrom'),
      latest('validTo'),
      this.places(),
      this.items(),
    ]);
    const moves = toMoves(opened, closed).slice(0, count);
    const actors = await this.users.actorsOf(
      moves.flatMap(({ by }) => by ?? []),
    );
    const names = new Map(items.map(({ slug, name }) => [slug, name]));
    return moves.map(({ branchId, by, ...move }) => {
      const place = places.get(branchId);
      return {
        ...move,
        ...(place ? namesOf(place) : { provider: null, branch: null }),
        item: names.get(move.slug) ?? null,
        by: by && actors(by),
      };
    });
  }

  private async places(): Promise<Map<string, BranchOfProvider>> {
    const places = await this.providers.listBranches({});
    return new Map(places.map((place) => [place.branch._id.toString(), place]));
  }
}

const namesOf = ({ provider, branch }: BranchOfProvider) => ({
  provider: { ar: provider.nameAr, en: provider.nameEn },
  branch: { ar: branch.nameAr, en: branch.nameEn },
});

/** Between the two in the middle when their number is even. */
function middleOf(sorted: number[]): number {
  const half = (sorted.length - 1) / 2;
  return Math.round((sorted[Math.floor(half)] + sorted[Math.ceil(half)]) / 2);
}

function toCompared(
  { slug, kind, name }: Pick<ComparedItem, 'slug' | 'kind' | 'name'>,
  offers: ItemPrice[],
): ComparedItem {
  const shown = offers.filter(({ hidden }) => !hidden);
  return {
    slug,
    kind,
    name,
    places: shown.length,
    prices:
      shown.length === 0
        ? null
        : {
            lowest: shown[0].price,
            middle: middleOf(shown.map(({ price }) => price)),
            highest: shown[shown.length - 1].price,
          },
  };
}
