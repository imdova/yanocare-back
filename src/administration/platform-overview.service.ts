import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, QueryFilter, Types } from 'mongoose';
import { AreasService, type AreaResponse } from '../areas/areas.service.js';
import {
  CareServicesService,
  type ServiceSettings,
} from '../care-services/care-services.service.js';
import type { Env } from '../config/env.schema.js';
import { Doctor } from '../doctors/doctor.schema.js';
import { Practice } from '../doctors/practice.schema.js';
import { servicesOf, visitTypes } from '../doctors/specialties.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import {
  MedicineOrder,
  type OrderStatus,
} from '../medicine-orders/medicine-order.schema.js';
import { Branch } from '../providers/branch.schema.js';
import { Provider, type ProviderType } from '../providers/provider.schema.js';
import {
  ServiceInterest,
  withStatus,
} from '../service-interests/service-interest.schema.js';
import {
  QuoteRequest,
  type QuoteStatus,
} from '../written-quotes/quote-request.schema.js';

/** Which places do a service. The other services belong to doctors. */
const placesOf: Record<string, ProviderType> = {
  'lab-tests': 'lab',
  'checkup-packages': 'lab',
  scans: 'scan_centre',
  medicines: 'pharmacy',
};
/** Our own team collects quotes for these, so no place has to be ready. */
const byOurTeam = ['surgeries', 'nursing-care'];

const closedRequests: RequestStatus[] = [
  'completed',
  'no_show',
  'expired',
  'cancelled',
];
const closedOrders: OrderStatus[] = ['delivered', 'cancelled'];
const closedQuotes: QuoteStatus[] = ['closed', 'cancelled'];

export interface ServiceOverview extends ServiceSettings {
  /** Open places or doctors that can do it. Null when it needs none. */
  ready: number | null;
  readyAre: 'places' | 'doctors' | null;
  /** People who asked for it, and whom nobody called yet. */
  interested: number;
}

export interface AreaOverview extends AreaResponse {
  active: boolean;
  openPlaces: number;
  openRequests: number;
}

export interface PlatformOverview {
  services: ServiceOverview[];
  areas: AreaOverview[];
  messages: {
    /** `test` only reaches our own test numbers. */
    sms: 'off' | 'test' | 'on';
    email: 'off' | 'on';
  };
}

/** What an administrator has to know before opening or closing something. */
@Injectable()
export class PlatformOverviewService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async get(): Promise<PlatformOverview> {
    const [services, areas] = await Promise.all([
      this.withReadiness(),
      this.withWork(),
    ]);
    return { services, areas, messages: this.messages() };
  }

  private async withReadiness(): Promise<ServiceOverview[]> {
    const [settings, ids, interested, places, doctors] = await Promise.all([
      this.services.listSettings(),
      this.services.namesById(),
      this.countBy(ServiceInterest, 'serviceId', withStatus('new')),
      this.openPlacesByType(),
      this.doctorsByService(),
    ]);
    const idOf = new Map([...ids].map(([id, { slug }]) => [slug, id]));
    return settings.map((service) => {
      const { slug } = service;
      const type = placesOf[slug];
      const isOurs = byOurTeam.includes(slug);
      return {
        ...service,
        ready: isOurs
          ? null
          : ((type ? places.get(type) : doctors.get(slug)) ?? 0),
        readyAre: isOurs ? null : type ? 'places' : 'doctors',
        interested: interested.get(idOf.get(slug) ?? '') ?? 0,
      };
    });
  }

  private async withWork(): Promise<AreaOverview[]> {
    const [areas, ids, places, ...work] = await Promise.all([
      this.areas.listAll(),
      this.areas.idsBySlug(),
      this.countBy(Branch, 'areaId', { verified: true }),
      this.countBy(LabScanRequest, 'areaId', {
        status: { $nin: closedRequests },
      }),
      this.countBy(MedicineOrder, 'areaId', { status: { $nin: closedOrders } }),
      this.countBy(QuoteRequest, 'areaId', { status: { $nin: closedQuotes } }),
    ]);
    return areas.map((area) => {
      const id = ids.get(area.slug) ?? '';
      return {
        ...area,
        openPlaces: places.get(id) ?? 0,
        openRequests: work.reduce(
          (sum, count) => sum + (count.get(id) ?? 0),
          0,
        ),
      };
    });
  }

  private messages(): PlatformOverview['messages'] {
    const hasSms = this.config.get('SMS_PROVIDER', { infer: true }) !== 'none';
    const isTest = this.config.get('SMS_TEST_NUMBERS', { infer: true });
    const email = this.config.get('EMAIL_PROVIDER', { infer: true });
    return {
      sms: !hasSms ? 'off' : isTest ? 'test' : 'on',
      email: email === 'none' ? 'off' : 'on',
    };
  }

  private async openPlacesByType(): Promise<Map<ProviderType, number>> {
    const [providers, branches] = await Promise.all([
      this.connection.model<Provider>(Provider.name).find().select('type'),
      this.countBy(Branch, 'providerId', { verified: true }),
    ]);
    const places = new Map<ProviderType, number>();
    for (const { _id, type } of providers) {
      const open = branches.get(_id.toString()) ?? 0;
      places.set(type, (places.get(type) ?? 0) + open);
    }
    return places;
  }

  /** Each doctor counts once for a service, whatever the number of clinics. */
  private async doctorsByService(): Promise<Map<string, number>> {
    const [doctors, practices] = await Promise.all([
      this.connection
        .model<Doctor>(Doctor.name)
        .find({ verified: true })
        .select('specialty'),
      this.connection
        .model<Practice>(Practice.name)
        .find({ active: true })
        .select('doctorId fees'),
    ]);
    const counts = new Map([['ask-a-doctor', doctors.length]]);
    for (const { _id, specialty } of doctors) {
      const services = practices
        .filter(({ doctorId }) => doctorId.equals(_id))
        .flatMap(({ fees }) => visitTypes.filter((type) => fees[type]))
        .flatMap((type) => servicesOf(type, specialty));
      for (const slug of new Set(services)) {
        counts.set(slug, (counts.get(slug) ?? 0) + 1);
      }
    }
    return counts;
  }

  private async countBy<T>(
    entity: new () => T,
    field: keyof T & string,
    where: QueryFilter<T>,
  ): Promise<Map<string, number>> {
    const rows = await this.connection
      .model<T>(entity.name)
      .aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: where },
        { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      ]);
    return new Map(rows.map(({ _id, count }) => [String(_id), count]));
  }
}
