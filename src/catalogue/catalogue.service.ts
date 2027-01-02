import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  CatalogueItem,
  type CatalogueItemDocument,
  type CatalogueKind,
  type PackageAudience,
} from './catalogue-item.schema.js';
import type { SaveCatalogueItem } from './catalogue.schemas.js';
import { EmptySearch } from './empty-search.schema.js';
import {
  needsContrastAnswer,
  scanGroupOf,
  type ScanGroup,
} from './scan-group.js';
import { matchRank, normalizeSearchText } from './search-text.js';

const maxResults = 8;

export interface CatalogueItemResponse {
  slug: string;
  kind: CatalogueKind;
  name: LocalizedText;
  needsSide: boolean;
  /** The prescription may ask for contrast, which changes the price. */
  needsContrast: boolean;
  /** The kind of machine. Null for a test. */
  scanGroup: ScanGroup | null;
  /** The tests in a check-up package. Empty for everything else. */
  includes: string[];
  audience: PackageAudience | null;
}

/** One in a full list, which the website searches by itself while typing. */
export interface ListedItem extends CatalogueItemResponse {
  searchTerms: string[];
}

export interface CatalogueEntry extends CatalogueItemResponse {
  active: boolean;
  searchTerms: string[];
}

/** Words that found nothing when patients typed them. */
export type MissedSearch = Pick<EmptySearch, 'text' | 'count' | 'lastAt'>;

@Injectable()
export class CatalogueService {
  constructor(
    @InjectModel(CatalogueItem.name)
    private readonly items: Model<CatalogueItem>,
    @InjectModel(EmptySearch.name)
    private readonly emptySearches: Model<EmptySearch>,
  ) {}

  async search(text: string): Promise<CatalogueItemResponse[]> {
    const query = normalizeSearchText(text);
    if (!query) return [];
    // Normalised text holds letters, digits and spaces only, so it is safe in a pattern.
    const candidates = await this.items
      .find({
        active: true,
        $and: query
          .split(' ')
          .map((word) => ({ searchTerms: { $regex: word } })),
      })
      .limit(100)
      .exec();

    const found = candidates
      .map((item) => ({ item, rank: matchRank(item.searchTerms, query) }))
      .filter((match) => match.rank !== null)
      .sort(
        (a, b) =>
          a.rank! - b.rank! || a.item.nameAr.localeCompare(b.item.nameAr, 'ar'),
      )
      .slice(0, maxResults)
      .map(({ item }) => toResponse(item));
    if (found.length === 0) await this.rememberEmpty(query);
    return found;
  }

  /** Words people typed that still find nothing, the most common first. */
  async listEmptySearches(): Promise<MissedSearch[]> {
    const [missed, items] = await Promise.all([
      this.emptySearches
        .find({ ignored: { $ne: true } })
        .sort({ count: -1, lastAt: -1 })
        .limit(200)
        .lean(),
      this.items.find({ active: true }).select('searchTerms').lean(),
    ]);
    const isFound = (text: string) =>
      items.some(({ searchTerms }) => matchRank(searchTerms, text) !== null);
    return missed
      .filter(({ text }) => !isFound(text))
      .slice(0, 50)
      .map(({ text, count, lastAt }) => ({ text, count, lastAt }));
  }

  /** Words that are not about a test or a scan. They stay off the list. */
  async ignoreSearch(text: string): Promise<void> {
    await this.emptySearches.updateOne({ text }, { ignored: true });
  }

  /** Hidden items too, with the words that find them. */
  async listAll(): Promise<CatalogueEntry[]> {
    const items = await this.items.find().sort({ kind: -1, nameAr: 1 });
    return items.map((item) => ({
      ...toResponse(item),
      active: item.active,
      searchTerms: item.searchTerms,
    }));
  }

  /** Never changes an item that already has this slug. */
  async add(slug: string, input: SaveCatalogueItem): Promise<void> {
    if (await this.items.exists({ slug })) {
      throw new ApiException('item_exists');
    }
    const fields = await this.toFields(input);
    await this.items.create({ ...fields, slug, kind: input.kind });
  }

  /** Its slug and kind never change. */
  async change(slug: string, input: SaveCatalogueItem): Promise<void> {
    const { matchedCount } = await this.items.updateOne(
      { slug },
      await this.toFields(input),
      { runValidators: true },
    );
    if (matchedCount === 0) throw new ApiException('item_not_found');
  }

  private async toFields({
    name,
    synonyms,
    needsSide,
    active,
    includes,
    audience,
  }: SaveCatalogueItem) {
    // Every test must exist, so a package never lists an empty name.
    await this.requireAll(includes);
    const terms = [name.ar, name.en, ...synonyms].map(normalizeSearchText);
    return {
      nameAr: name.ar,
      nameEn: name.en,
      searchTerms: [...new Set(terms.filter(Boolean))],
      needsSide,
      active,
      includes,
      audience,
    };
  }

  /** Never keeps numbers, which could be a phone or an ID. */
  private async rememberEmpty(text: string): Promise<void> {
    if (text.length < 3 || text.length > 40 || /\d{5}/.test(text)) return;
    await this.emptySearches.updateOne(
      { text },
      { $inc: { count: 1 }, $set: { lastAt: new Date() } },
      { upsert: true },
    );
  }

  /** Single tests or scans. Packages have their own list. */
  async list(kind: CatalogueKind): Promise<ListedItem[]> {
    const items = await this.itemsOf(kind);
    return items
      .filter(({ includes }) => includes.length === 0)
      .map((item) => ({ ...toResponse(item), searchTerms: item.searchTerms }));
  }

  /** Everything a place can price: packages too. */
  async listOrderable(kind: CatalogueKind): Promise<CatalogueItemResponse[]> {
    return (await this.itemsOf(kind)).map(toResponse);
  }

  private async itemsOf(kind: CatalogueKind): Promise<CatalogueItemDocument[]> {
    const items = await this.items.find({ kind, active: true }).exec();
    return items.sort((a, b) => a.nameAr.localeCompare(b.nameAr, 'ar'));
  }

  async get(slug: string): Promise<CatalogueItemResponse> {
    const [item] = await this.requireAll([slug]);
    return toResponse(item);
  }

  /** In the order asked for. Fails if any item is missing or no longer offered. */
  async requireAll(slugs: string[]): Promise<CatalogueItemDocument[]> {
    const found = await this.items
      .find({ slug: { $in: slugs }, active: true })
      .exec();
    const bySlug = new Map(found.map((item) => [item.slug, item]));
    return slugs.map((slug) => {
      const item = bySlug.get(slug);
      if (!item) throw new ApiException('item_not_found');
      return item;
    });
  }
}

function toResponse(item: CatalogueItemDocument): CatalogueItemResponse {
  return {
    slug: item.slug,
    kind: item.kind,
    name: { ar: item.nameAr, en: item.nameEn },
    needsSide: item.needsSide,
    needsContrast: needsContrastAnswer(item),
    scanGroup: item.kind === 'scan' ? scanGroupOf(item.nameEn) : null,
    includes: item.includes,
    audience: item.audience ?? null,
  };
}
