import { Injectable } from '@nestjs/common';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { AreaDocument } from './area.schema.js';
import { AreasRepository } from './areas.repository.js';

export interface AreaResponse {
  slug: string;
  city: string;
  name: LocalizedText;
}

@Injectable()
export class AreasService {
  constructor(private readonly areas: AreasRepository) {}

  async list(): Promise<AreaResponse[]> {
    const areas = await this.areas.listActive();
    return areas.map(({ slug, city, nameAr, nameEn }) => ({
      slug,
      city,
      name: { ar: nameAr, en: nameEn },
    }));
  }

  async namesById(): Promise<Map<string, LocalizedText>> {
    return new Map(
      [...(await this.activeById())].map(([id, area]) => [
        id,
        { ar: area.nameAr, en: area.nameEn },
      ]),
    );
  }

  /** For what already happened, so areas that closed since are here too. */
  async allNamesById(): Promise<Map<string, LocalizedText>> {
    const areas = await this.areas.listAll();
    return new Map(
      areas.map(({ _id, nameAr, nameEn }) => [
        _id.toString(),
        { ar: nameAr, en: nameEn },
      ]),
    );
  }

  async idsBySlug(): Promise<Map<string, string>> {
    const areas = await this.areas.listAll();
    return new Map(areas.map(({ _id, slug }) => [slug, _id.toString()]));
  }

  /** Closed areas too. */
  async listAll(): Promise<(AreaResponse & { active: boolean })[]> {
    const areas = await this.areas.listAll();
    return areas.map(({ slug, city, nameAr, nameEn, active }) => ({
      slug,
      city,
      name: { ar: nameAr, en: nameEn },
      active,
    }));
  }

  async setActive(slug: string, active: boolean): Promise<void> {
    const area = await this.areas.setActive(slug, active);
    if (!area) throw new ApiException('area_not_found');
  }

  async activeById(): Promise<Map<string, AreaDocument>> {
    const areas = await this.areas.listActive();
    return new Map(areas.map((area) => [area._id.toString(), area]));
  }

  async requireBySlug(slug: string): Promise<AreaDocument> {
    const area = await this.areas.findActiveBySlug(slug);
    if (!area) throw new ApiException('area_not_found');
    return area;
  }
}
