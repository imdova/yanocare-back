import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { CareServiceDocument } from './care-service.schema.js';
import { CareServicesRepository } from './care-services.repository.js';
import {
  isBookable,
  isPublic,
  type ServiceEngine,
  type ServiceState,
} from './service-state.js';

export interface CareServiceResponse {
  slug: string;
  name: LocalizedText;
  engine: ServiceEngine;
  /** False means the page takes a request instead of a booking. */
  bookable: boolean;
}

export interface ServiceSettings {
  slug: string;
  name: LocalizedText;
  engine: ServiceEngine;
  defaultState: ServiceState;
  areas: { area: string; state: ServiceState }[];
}

export interface ServiceInArea {
  service: CareServiceDocument;
  state: ServiceState;
}

@Injectable()
export class CareServicesService {
  constructor(
    private readonly services: CareServicesRepository,
    private readonly areas: AreasService,
  ) {}

  async listPublic(areaSlug?: string): Promise<CareServiceResponse[]> {
    const [services, states] = await Promise.all([
      this.services.list(),
      this.statesFor(areaSlug),
    ]);
    return services
      .map((service) => this.inArea(service, states))
      .filter(({ state }) => isPublic(state))
      .map(toResponse);
  }

  async getPublic(
    slug: string,
    areaSlug?: string,
  ): Promise<CareServiceResponse> {
    return toResponse(await this.requirePublic(slug, areaSlug));
  }

  /** A hidden or internal service answers exactly like one that does not exist. */
  async requirePublic(slug: string, areaSlug?: string): Promise<ServiceInArea> {
    const [service, states] = await Promise.all([
      this.services.findBySlug(slug),
      this.statesFor(areaSlug),
    ]);
    if (!service) throw new ApiException('service_not_found');
    const found = this.inArea(service, states);
    if (!isPublic(found.state)) throw new ApiException('service_not_found');
    return found;
  }

  /** Refuses a service that does not take requests in this area. */
  async requireBookable(slug: string, areaSlug?: string): Promise<void> {
    const { bookable } = await this.getPublic(slug, areaSlug).catch(() => ({
      bookable: false,
    }));
    if (!bookable) throw new ApiException('service_not_open');
  }

  async namesById(): Promise<
    Map<string, { slug: string; name: LocalizedText }>
  > {
    return new Map(
      (await this.services.list()).map(({ id, slug, nameAr, nameEn }) => [
        id as string,
        { slug, name: { ar: nameAr, en: nameEn } },
      ]),
    );
  }

  async idOf(slug: string): Promise<Types.ObjectId> {
    const service = await this.services.findBySlug(slug);
    if (!service) throw new ApiException('service_not_found');
    return service._id;
  }

  /** Every service with its default state and the areas that differ. */
  async listSettings(): Promise<ServiceSettings[]> {
    const [services, rows, areas] = await Promise.all([
      this.services.list(),
      this.services.listAreaStates(),
      this.areas.activeById(),
    ]);
    return services.map((service) => ({
      slug: service.slug,
      name: { ar: service.nameAr, en: service.nameEn },
      engine: service.engine,
      defaultState: service.defaultState,
      areas: rows.flatMap(({ serviceId, areaId, state }) => {
        const area = areas.get(areaId.toString());
        return area && serviceId.equals(service._id)
          ? [{ area: area.slug, state }]
          : [];
      }),
    }));
  }

  /** Without an area it sets the default. `null` removes an area's own state. */
  async setState(
    slug: string,
    areaSlug: string | undefined,
    state: ServiceState | null,
  ): Promise<void> {
    const service = await this.services.findBySlug(slug);
    if (!service) throw new ApiException('service_not_found');
    if (areaSlug) {
      const area = await this.areas.requireBySlug(areaSlug);
      await this.services.setAreaState(service._id, area._id, state);
    } else if (state) {
      await this.services.setDefaultState(slug, state);
    }
  }

  private async statesFor(
    areaSlug?: string,
  ): Promise<Map<string, ServiceState>> {
    if (!areaSlug) return new Map();
    const area = await this.areas.requireBySlug(areaSlug);
    return this.services.statesInArea(area._id);
  }

  private inArea(
    service: CareServiceDocument,
    states: Map<string, ServiceState>,
  ): ServiceInArea {
    return { service, state: states.get(service.id) ?? service.defaultState };
  }
}

function toResponse({ service, state }: ServiceInArea): CareServiceResponse {
  return {
    slug: service.slug,
    name: { ar: service.nameAr, en: service.nameEn },
    engine: service.engine,
    bookable: isBookable(state),
  };
}
