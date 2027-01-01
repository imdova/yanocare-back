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
    const areas = await this.areas.listActive();
    return new Map(
      areas.map((a) => [a._id.toString(), { ar: a.nameAr, en: a.nameEn }]),
    );
  }

  async requireBySlug(slug: string): Promise<AreaDocument> {
    const area = await this.areas.findActiveBySlug(slug);
    if (!area) throw new ApiException('area_not_found');
    return area;
  }
}
