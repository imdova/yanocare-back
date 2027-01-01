import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../auth/users.service.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { writeInterestSheet } from './interest-sheet.js';
import type {
  InterestStatus,
  ServiceInterestDocument,
} from './service-interest.schema.js';
import {
  ServiceInterestsRepository,
  type InterestFilter,
} from './service-interests.repository.js';
import type {
  FollowUpInput,
  InterestFilters,
  SearchInterests,
} from './service-interests.schemas.js';

export const interestsPerPage = 20;
const maxExported = 5000;

interface Named {
  slug: string;
  name: LocalizedText;
}

export interface InterestResponse {
  id: string;
  name: string;
  mobile: string;
  service: Named | null;
  area: Named | null;
  status: InterestStatus;
  sentAt: Date;
  followUps: {
    to: InterestStatus | null;
    note: string | null;
    by: string | null;
    at: Date;
  }[];
}

export interface InterestList {
  total: number;
  pages: number;
  rows: InterestResponse[];
}

export interface Demand {
  total: number;
  services: (Named & { count: number })[];
  areas: (Named & { count: number })[];
  cells: { service: string; area: string; count: number }[];
}

/** The team's side: who waits for which service, and who was called. */
@Injectable()
export class InterestFollowUpService {
  constructor(
    private readonly interests: ServiceInterestsRepository,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  /** Where to open next: the most wanted services and areas first. */
  async demand(): Promise<Demand> {
    const [counts, names] = await Promise.all([
      this.interests.countByServiceAndArea(),
      this.names(),
    ]);
    const cells = counts.flatMap(({ serviceId, areaId, count }) => {
      const service = names.services.get(serviceId);
      const area = names.areas.get(areaId);
      return service && area ? [{ service, area, count }] : [];
    });
    const ranked = (key: 'service' | 'area') => {
      const totals = new Map<Named, number>();
      for (const cell of cells) {
        totals.set(cell[key], (totals.get(cell[key]) ?? 0) + cell.count);
      }
      return [...totals]
        .map(([named, count]) => ({ ...named, count }))
        .sort((a, b) => b.count - a.count);
    };
    return {
      total: cells.reduce((sum, { count }) => sum + count, 0),
      services: ranked('service'),
      areas: ranked('area'),
      cells: cells.map(({ service, area, count }) => ({
        service: service.slug,
        area: area.slug,
        count,
      })),
    };
  }

  async search({
    page,
    mobile,
    ...filters
  }: SearchInterests): Promise<InterestList> {
    const filter = { ...(await this.toFilter(filters)), mobile };
    const { total, rows } = await this.interests.find(filter, {
      skip: (page - 1) * interestsPerPage,
      limit: interestsPerPage,
    });
    return {
      total,
      pages: Math.max(1, Math.ceil(total / interestsPerPage)),
      rows: await this.toResponses(rows),
    };
  }

  /** The file leaves the platform, so who took it is written down first. */
  async export(
    actorUserId: Types.ObjectId,
    filters: InterestFilters,
  ): Promise<Buffer> {
    const filter = await this.toFilter(filters);
    await this.audit.record(
      actorUserId,
      'interests_exported',
      Object.values(filters).filter(Boolean).join(' ') || 'all',
    );
    const { rows } = await this.interests.find(filter, {
      skip: 0,
      limit: maxExported,
    });
    return writeInterestSheet(await this.toResponses(rows));
  }

  async followUp(
    actorUserId: Types.ObjectId,
    id: string,
    { status, note }: FollowUpInput,
  ): Promise<void> {
    const found = await this.interests.followUp(id, {
      to: status,
      note,
      actorUserId,
      at: new Date(),
    });
    if (!found) throw new ApiException('not_found');
  }

  markCalled(actorUserId: Types.ObjectId, ids: string[]): Promise<void> {
    return this.interests.markCalled(ids, {
      to: 'called',
      actorUserId,
      at: new Date(),
    });
  }

  private async toFilter({
    service,
    area,
    status,
  }: InterestFilters): Promise<InterestFilter> {
    return {
      serviceId: service ? await this.services.idOf(service) : undefined,
      areaId: area ? (await this.areas.requireBySlug(area))._id : undefined,
      status,
    };
  }

  private async toResponses(
    rows: ServiceInterestDocument[],
  ): Promise<InterestResponse[]> {
    const [names, emails] = await Promise.all([
      this.names(),
      this.users.emailsOf(
        rows.flatMap((row) => row.followUps.map((step) => step.actorUserId)),
      ),
    ]);
    return rows.map((row) => ({
      id: row._id.toString(),
      name: row.name,
      mobile: row.mobile,
      service: names.services.get(row.serviceId.toString()) ?? null,
      area: names.areas.get(row.areaId.toString()) ?? null,
      status: row.status,
      sentAt: row.createdAt,
      followUps: row.followUps.map(({ to, note, actorUserId, at }) => ({
        to: to ?? null,
        note: note ?? null,
        by: emails.get(actorUserId.toString()) || null,
        at,
      })),
    }));
  }

  private async names(): Promise<
    Record<'services' | 'areas', Map<string, Named>>
  > {
    const [services, areas] = await Promise.all([
      this.services.namesById(),
      this.areas.activeById(),
    ]);
    return {
      services,
      areas: new Map(
        [...areas].map(([id, { slug, nameAr, nameEn }]) => [
          id,
          { slug, name: { ar: nameAr, en: nameEn } },
        ]),
      ),
    };
  }
}
