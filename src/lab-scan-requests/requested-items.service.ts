import { Injectable } from '@nestjs/common';
import { CatalogueService } from '../catalogue/catalogue.service.js';
import { needsContrastAnswer } from '../catalogue/scan-group.js';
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
      const { side, contrast } = chosen[index];
      if (needsSide && !side) throw new ApiException('side_required');
      const needsContrast = needsContrastAnswer({ kind, nameEn });
      if (needsContrast && !contrast) {
        throw new ApiException('contrast_required');
      }
      return {
        slug,
        kind,
        nameAr,
        nameEn,
        ...(needsSide && { side }),
        ...(needsContrast && { contrast }),
      };
    });
  }
}
