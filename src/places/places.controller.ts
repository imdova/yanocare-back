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
import { PricesService } from '../prices/prices.service.js';
import type { OpeningHours } from '../providers/branch.schema.js';
import { itemKindOf } from '../providers/provider.schema.js';
import { ProvidersService } from '../providers/providers.service.js';

/** What a visitor may see. The phone number comes with a confirmed booking. */
export interface PlaceResponse extends Pick<
  BranchResponse,
  'id' | 'providerId' | 'type' | 'provider' | 'branch' | 'address'
> {
  area: Pick<AreaResponse, 'slug' | 'name'>;
  location: { latitude: number; longitude: number };
  hours: Pick<OpeningHours, 'opensAt' | 'closesAt' | 'closedDays'> | null;
  /** Whole piastres. Null when the lab does not visit homes. */
  homeCollectionFee: number | null;
  insurers: string[];
  /**
   * What it does, without the prices: other places read this too. A patient
   * gets the price with an offer.
   */
  items: string[];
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
    private readonly prices: PricesService,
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
    const [found, areas, ratings, items] = await Promise.all([
      this.providers.listBranches({ verified: true, ...(id && { _id: id }) }),
      this.areas.activeById(),
      this.bookings.ratings(),
      this.prices.itemsByPlace(),
    ]);
    return found.flatMap((item) => {
      const area = areas.get(item.branch.areaId.toString());
      // Clinics and pharmacies have their own pages.
      if (!area || !itemKindOf[item.provider.type]) return [];
      const { id, providerId, type, provider, branch, address } =
        toBranchResponse(item);
      const { latitude, longitude, hours, homeCollectionFee } = item.branch;
      return [
        {
          id,
          providerId,
          type,
          provider,
          branch,
          address,
          area: { slug: area.slug, name: { ar: area.nameAr, en: area.nameEn } },
          location: { latitude, longitude },
          hours: hours
            ? {
                opensAt: hours.opensAt,
                closesAt: hours.closesAt,
                closedDays: hours.closedDays,
              }
            : null,
          homeCollectionFee: homeCollectionFee ?? null,
          insurers: item.branch.insurers,
          items: items.get(id) ?? [],
          rating: ratings.get(id) ?? null,
        },
      ];
    });
  }
}
