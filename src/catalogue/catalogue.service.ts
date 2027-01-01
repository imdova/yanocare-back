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
import { matchRank, normalizeSearchText } from './search-text.js';

const maxResults = 8;

export interface CatalogueItemResponse {
  slug: string;
  kind: CatalogueKind;
  name: LocalizedText;
  needsSide: boolean;
  /** The tests in a check-up package. Empty for everything else. */
  includes: string[];
  audience: PackageAudience | null;
}

export interface CatalogueEntry extends CatalogueItemResponse {
  active: boolean;
  searchTerms: string[];
}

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

  /** Words people typed that found nothing, the most common first. */
  listEmptySearches(): Promise<EmptySearch[]> {
    return this.emptySearches.find().sort({ count: -1 }).limit(50).exec();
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

  /** Adds an item, or changes one. Its slug and kind never change. */
  async save(slug: string, input: SaveCatalogueItem): Promise<void> {
    const { kind, name, synonyms, needsSide, active, includes, audience } =
      input;
    // Every test must exist, so a package never lists an empty name.
    await this.requireAll(includes);
    const terms = [name.ar, name.en, ...synonyms].map(normalizeSearchText);
    await this.items.updateOne(
      { slug },
      {
        $set: {
          nameAr: name.ar,
          nameEn: name.en,
          searchTerms: [...new Set(terms.filter(Boolean))],
          needsSide,
          active,
          includes,
          audience,
        },
        $setOnInsert: { kind },
      },
      { upsert: true, runValidators: true },
    );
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
  async list(kind: CatalogueKind): Promise<CatalogueItemResponse[]> {
    return (await this.listOrderable(kind)).filter(
      ({ includes }) => includes.length === 0,
    );
  }

  /** Everything a place can price: packages too. */
  async listOrderable(kind: CatalogueKind): Promise<CatalogueItemResponse[]> {
    const items = await this.items.find({ kind, active: true }).exec();
    return items
      .sort((a, b) => a.nameAr.localeCompare(b.nameAr, 'ar'))
      .map(toResponse);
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
    includes: item.includes,
    audience: item.audience ?? null,
  };
}
