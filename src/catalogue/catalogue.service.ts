import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  CatalogueItem,
  type CatalogueItemDocument,
  type CatalogueKind,
} from './catalogue-item.schema.js';
import { matchRank, normalizeSearchText } from './search-text.js';

const maxResults = 8;

export interface CatalogueItemResponse {
  slug: string;
  kind: CatalogueKind;
  name: LocalizedText;
  needsSide: boolean;
}

@Injectable()
export class CatalogueService {
  constructor(
    @InjectModel(CatalogueItem.name)
    private readonly items: Model<CatalogueItem>,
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

    return candidates
      .map((item) => ({ item, rank: matchRank(item.searchTerms, query) }))
      .filter((match) => match.rank !== null)
      .sort(
        (a, b) =>
          a.rank! - b.rank! || a.item.nameAr.localeCompare(b.item.nameAr, 'ar'),
      )
      .slice(0, maxResults)
      .map(({ item }) => toResponse(item));
  }

  async list(kind: CatalogueKind): Promise<CatalogueItemResponse[]> {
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
  };
}
