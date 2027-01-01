import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { AreasService, type AreaResponse } from '../areas/areas.service.js';
import {
  BookingsRepository,
  type PlaceRating,
} from '../bookings/bookings.repository.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  toBranchResponse,
  type BranchResponse,
} from '../providers/branch.response.js';
import { itemKindOf } from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';

/** What a visitor may see. The phone number comes with a confirmed booking. */
export interface PlaceResponse extends Pick<
  BranchResponse,
  'id' | 'type' | 'provider' | 'branch' | 'address'
> {
  area: Pick<AreaResponse, 'slug' | 'name'>;
  location: { latitude: number; longitude: number };
  /** From completed visits only. Empty until there are enough of them. */
  rating: PlaceRating | null;
}

/** Labs and scan centres whose licence was checked. */
@Controller('places')
export class PlacesController {
  constructor(
    private readonly providers: ProvidersService,
    private readonly areas: AreasService,
    private readonly bookings: BookingsRepository,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Labs and scan centres patients can book' })
  list(): Promise<PlaceResponse[]> {
    return this.find();
  }

  @Get(':id')
  @ApiOperation({ summary: 'One branch' })
  async get(
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<PlaceResponse> {
    const [place] = await this.find(id);
    if (!place) throw new ApiException('branch_not_found');
    return place;
  }

  private async find(id?: string): Promise<PlaceResponse[]> {
    const [found, areas, ratings] = await Promise.all([
      this.providers.listBranches({ verified: true, ...(id && { _id: id }) }),
      this.areas.activeById(),
      this.bookings.ratings(),
    ]);
    return found.flatMap((item) => {
      const area = areas.get(item.branch.areaId.toString());
      // Clinics and pharmacies have their own pages.
      if (!area || !itemKindOf[item.provider.type]) return [];
      const { id, type, provider, branch, address } = toBranchResponse(item);
      const { latitude, longitude } = item.branch;
      return [
        {
          id,
          type,
          provider,
          branch,
          address,
          area: { slug: area.slug, name: { ar: area.nameAr, en: area.nameEn } },
          location: { latitude, longitude },
          rating: ratings.get(id) ?? null,
        },
      ];
    });
  }
}
