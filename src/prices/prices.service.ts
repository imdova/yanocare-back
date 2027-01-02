import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Types, type Connection, type Model } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { itemKindOf } from '../providers/provider.schema.js';
import {
  ProvidersService,
  type BranchOfProvider,
} from '../providers/providers.service.js';
import {
  BranchPrice,
  type BranchPriceDocument,
} from './branch-price.schema.js';
import {
  readPriceSheet,
  writePriceSheet,
  type ReadRow,
  type RowProblem,
  type SheetPrice,
} from './price-sheet.js';

const day = 24 * 60 * 60 * 1000;
/** Older prices must be checked again before a patient sees them. */
const freshDays = 30;
export const freshSince = () => new Date(Date.now() - freshDays * day);

export interface PriceChange {
  slug: string;
  name: LocalizedText;
  /** Whole piastres. `null` means not offered. */
  from: number | null;
  to: number | null;
}

/** One item the branch could offer, as it is today. */
export interface PricedItem extends SheetPrice {
  name: LocalizedText;
}

export interface PriceList {
  /** When the oldest price was checked, or null when there are none. */
  checkedAt: Date | null;
  items: PricedItem[];
}

export interface PriceFileResult {
  changes: PriceChange[];
  unchanged: number;
  problems: { row: number; slug: string; problem: RowProblem }[];
}

export interface PlacePrice {
  branchId: string;
  provider: LocalizedText;
  branch: LocalizedText;
  price: number;
  /** In the place's words. Empty when there is none. */
  preparation: string;
}

export interface PriceSummary {
  count: number;
  checkedAt: Date;
}

export interface PriceRange {
  places: number;
  from: number;
  to: number;
}

interface LoadedPrices {
  items: { slug: string; name: LocalizedText }[];
  /** Today's prices, by item. */
  current: Map<string, SheetPrice>;
  checkedAt: Date | null;
}

interface Comparison {
  result: PriceFileResult;
  rows: SheetPrice[];
  current: Map<string, SheetPrice>;
}

@Injectable()
export class PricesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(BranchPrice.name)
    private readonly prices: Model<BranchPrice>,
    private readonly providers: ProvidersService,
    private readonly catalogue: CatalogueService,
    private readonly audit: AuditService,
  ) {}

  /** How many prices each branch has today, and when the oldest was checked. */
  async summaries(): Promise<Map<string, PriceSummary>> {
    const rows = await this.prices.aggregate<{
      _id: Types.ObjectId;
      count: number;
      checkedAt: Date;
    }>([
      { $match: { validTo: null } },
      {
        $group: {
          _id: '$branchId',
          count: { $sum: 1 },
          checkedAt: { $min: '$checkedAt' },
        },
      },
    ]);
    return new Map(rows.map(({ _id, ...rest }) => [_id.toString(), rest]));
  }

  async sheet(branchId: string): Promise<Buffer> {
    const { items, current } = await this.load(branchId);
    return writePriceSheet(
      items.map(({ slug, name }) => ({
        slug,
        nameAr: name.ar,
        nameEn: name.en,
      })),
      current,
    );
  }

  async list(branchId: string): Promise<PriceList> {
    const { items, current, checkedAt } = await this.load(branchId);
    return {
      checkedAt,
      items: items.map(({ slug, name }) => ({
        ...(current.get(slug) ?? {
          slug,
          price: null,
          exclusions: '',
          preparation: '',
        }),
        name,
      })),
    };
  }

  /** The place says that today's prices are still right. */
  async confirm(branchId: string, staffId: Types.ObjectId): Promise<void> {
    const { branch } = await this.requireBranch(branchId);
    await this.prices.updateMany(
      { branchId: branch._id, validTo: null },
      { checkedAt: new Date() },
    );
    await this.audit.record(staffId, 'prices_changed', branchId);
  }

  /** What the file would change. Saves nothing. */
  async check(branchId: string, file: Buffer): Promise<PriceFileResult> {
    return (await this.compareFile(branchId, file)).result;
  }

  async saveFile(
    branchId: string,
    file: Buffer,
    staffId: Types.ObjectId,
  ): Promise<PriceFileResult> {
    return this.apply(
      branchId,
      await this.compareFile(branchId, file),
      staffId,
    );
  }

  async save(
    branchId: string,
    prices: SheetPrice[],
    staffId: Types.ObjectId,
  ): Promise<PriceFileResult> {
    const loaded = await this.load(branchId);
    const known = new Set(loaded.items.map(({ slug }) => slug));
    const read = prices.map((price, index): ReadRow => {
      const row = { row: index + 1, slug: price.slug };
      return known.has(price.slug)
        ? { ...row, price }
        : { ...row, problem: 'unknown_item' };
    });
    return this.apply(branchId, compare(read, loaded), staffId);
  }

  /** All rows or none. Items that are not mentioned keep their price. */
  private async apply(
    branchId: string,
    { result, rows, current }: Comparison,
    staffId: Types.ObjectId,
  ): Promise<PriceFileResult> {
    if (result.problems.length > 0) {
      throw new ApiException('price_file_has_errors');
    }
    const now = new Date();
    const branch = new Types.ObjectId(branchId);
    const same = rows.filter((row) => isSame(row, current.get(row.slug)));
    const changed = rows.filter((row) => !same.includes(row));
    const today = (list: SheetPrice[]) => ({
      branchId: branch,
      validTo: null,
      slug: { $in: list.map(({ slug }) => slug) },
    });
    await this.connection.transaction(async (session) => {
      await this.prices.updateMany(
        today(same),
        { checkedAt: now },
        { session },
      );
      await this.prices.updateMany(
        today(changed),
        { validTo: now, closedBy: staffId },
        { session },
      );
      await this.prices.insertMany(
        changed.flatMap(({ price, ...row }) =>
          price === null
            ? []
            : [
                {
                  ...row,
                  price,
                  branchId: branch,
                  validFrom: now,
                  validTo: null,
                  checkedAt: now,
                  savedBy: staffId,
                },
              ],
        ),
        { session },
      );
    });
    await this.audit.record(staffId, 'prices_changed', branchId);
    return result;
  }

  /** Prices a patient may see today, for these items. */
  async fresh(slugs: string[]): Promise<BranchPriceDocument[]> {
    return this.prices
      .find({
        slug: { $in: slugs },
        validTo: null,
        checkedAt: { $gte: freshSince() },
      })
      .exec();
  }

  /** What each place offers patients today, without the prices. */
  async itemsByPlace(): Promise<Map<string, string[]>> {
    const rows = await this.prices.aggregate<{
      _id: Types.ObjectId;
      slugs: string[];
    }>([
      { $match: { validTo: null, checkedAt: { $gte: freshSince() } } },
      { $group: { _id: '$branchId', slugs: { $addToSet: '$slug' } } },
    ]);
    return new Map(rows.map(({ _id, slugs }) => [_id.toString(), slugs]));
  }

  /** The lowest and highest price of one item, or null when nobody lists it. */
  async range(slug: string): Promise<PriceRange | null> {
    const rows = await this.fresh([slug]);
    const open = await this.providers.listBranches({
      _id: { $in: rows.map((row) => row.branchId) },
      verified: true,
    });
    const ids = new Set(open.map(({ branch }) => branch._id.toString()));
    const prices = rows
      .filter((row) => ids.has(row.branchId.toString()))
      .map(({ price }) => price);
    if (prices.length === 0) return null;
    return {
      places: prices.length,
      from: Math.min(...prices),
      to: Math.max(...prices),
    };
  }

  /** What each place charges for each of these items today, lowest first. */
  async byPlace(slugs: string[]): Promise<Map<string, PlacePrice[]>> {
    const rows = await this.fresh(slugs);
    const open = await this.providers.listBranches({
      _id: { $in: rows.map((row) => row.branchId) },
      verified: true,
    });
    const places = new Map(
      open.map((place) => [place.branch._id.toString(), place]),
    );
    const prices = new Map<string, PlacePrice[]>();
    for (const row of rows.sort((a, b) => a.price - b.price)) {
      const place = places.get(row.branchId.toString());
      if (!place) continue;
      const { provider, branch } = place;
      prices.set(row.slug, [
        ...(prices.get(row.slug) ?? []),
        {
          branchId: row.branchId.toString(),
          provider: { ar: provider.nameAr, en: provider.nameEn },
          branch: { ar: branch.nameAr, en: branch.nameEn },
          price: row.price,
          preparation: row.preparation,
        },
      ]);
    }
    return prices;
  }

  private async compareFile(
    branchId: string,
    file: Buffer,
  ): Promise<Comparison> {
    const loaded = await this.load(branchId);
    const known = new Set(loaded.items.map(({ slug }) => slug));
    return compare(await readPriceSheet(file, known), loaded);
  }

  private async load(branchId: string): Promise<LoadedPrices> {
    const { branch, provider } = await this.requireBranch(branchId);
    const kind = itemKindOf[provider.type];
    if (!kind) throw new ApiException('branch_not_found');
    const [items, rows] = await Promise.all([
      this.catalogue.listOrderable(kind),
      this.prices.find({ branchId: branch._id, validTo: null }),
    ]);
    const current = new Map<string, SheetPrice>(
      rows.map(({ slug, price, exclusions, preparation }) => [
        slug,
        { slug, price, exclusions, preparation },
      ]),
    );
    const checked = rows.map(({ checkedAt }) => checkedAt.getTime());
    return {
      items,
      current,
      checkedAt: checked.length > 0 ? new Date(Math.min(...checked)) : null,
    };
  }

  private async requireBranch(id: string): Promise<BranchOfProvider> {
    const [found] = await this.providers.listBranches({ _id: id });
    if (!found) throw new ApiException('branch_not_found');
    return found;
  }
}

function compare(
  read: ReadRow[],
  { items, current }: LoadedPrices,
): Comparison {
  const names = new Map(items.map(({ slug, name }) => [slug, name]));
  const rows = read.flatMap(({ price }) => (price ? [price] : []));
  const changes = rows.filter((row) => !isSame(row, current.get(row.slug)));
  const result: PriceFileResult = {
    changes: changes.map((row) => ({
      slug: row.slug,
      name: names.get(row.slug)!,
      from: current.get(row.slug)?.price ?? null,
      to: row.price,
    })),
    unchanged: rows.filter(
      (row) => row.price !== null && !changes.includes(row),
    ).length,
    problems: read.flatMap(({ row, slug, problem }) =>
      problem ? [{ row, slug, problem }] : [],
    ),
  };
  return { result, rows, current };
}

function isSame(row: SheetPrice, now: SheetPrice | undefined): boolean {
  if (row.price === null || !now) return row.price === (now?.price ?? null);
  return (
    row.price === now.price &&
    row.exclusions === now.exclusions &&
    row.preparation === now.preparation
  );
}
