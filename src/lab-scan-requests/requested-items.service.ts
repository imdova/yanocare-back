import { Injectable } from '@nestjs/common';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { RequestedItem } from './lab-scan-request.schema.js';
import type { ItemChoice } from './lab-scan-requests.schemas.js';

/** Turns chosen names into items, with the names copied from the catalogue. */
@Injectable()
export class RequestedItemsService {
  constructor(private readonly catalogue: CatalogueService) {}

  async read(chosen: ItemChoice[]): Promise<RequestedItem[]> {
    const items = await this.catalogue.requireAll(chosen.map((i) => i.slug));
    return items.map(({ slug, kind, nameAr, nameEn, needsSide }, index) => {
      const { side } = chosen[index];
      if (needsSide && !side) throw new ApiException('side_required');
      return { slug, kind, nameAr, nameEn, ...(needsSide ? { side } : {}) };
    });
  }
}
