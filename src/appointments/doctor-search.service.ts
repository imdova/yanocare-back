import { Injectable } from '@nestjs/common';
import type { AreaDocument } from '../areas/area.schema.js';
import { AreasService } from '../areas/areas.service.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import {
  toDoctorResponse,
  toPracticeResponse,
  type DoctorResponse,
  type PracticeResponse,
} from '../doctors/doctor.response.js';
import {
  DoctorsService,
  type FullPractice,
} from '../doctors/doctors.service.js';
import { freeDays } from '../doctors/free-slots.js';
import {
  servicesOf,
  specialties,
  specialtySlugs,
  type VisitType,
} from '../doctors/specialties.js';
import { isSameInsurer } from '../insurers/insurer-names.js';
import { normalizeSearchText } from '../catalogue/search-text.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { cairoDate } from '../shared/cairo-date.js';
import { distanceKm } from '../shared/distance.js';
import { AppointmentsRepository } from './appointments.repository.js';
import type { SearchDoctors, SlotsQuery } from './appointments.schemas.js';

/** How far ahead a list looks for a free time. */
const searchDays = 14;
const shownTimes = 3;

export interface DoctorResult {
  doctor: DoctorResponse;
  practice: PracticeResponse;
  /** Whole piastres, for the chosen visit type. */
  fee: number;
  /** In a straight line from the middle of the chosen area. */
  distanceKm: number | null;
  /** The nearest day with something free. */
  next: { date: string; times: string[]; more: number };
}

export interface DoctorProfile {
  doctor: DoctorResponse;
  practices: PracticeResponse[];
  /** The visit types patients can book now. */
  types: VisitType[];
}

@Injectable()
export class DoctorSearchService {
  constructor(
    private readonly doctors: DoctorsService,
    private readonly appointments: AppointmentsRepository,
    private readonly areas: AreasService,
    private readonly services: CareServicesService,
  ) {}

  /** One result for each doctor: the clinic that suits the chosen order best. */
  async search(query: SearchDoctors): Promise<DoctorResult[]> {
    const { type, gender, area: areaSlug, sort } = query;
    const areas = await this.areas.activeById();
    const area = areaSlug ? await this.areas.requireBySlug(areaSlug) : null;
    const wanted = specialtySlugs.filter((slug) =>
      query.specialty
        ? slug === query.specialty
        : type !== 'clinic' ||
          (specialties[slug].services as readonly string[]).includes(
            query.service,
          ),
    );
    const found = await this.doctors.listOpen({
      specialty: { $in: wanted },
      ...(gender && { gender }),
    });
    const open = await this.openOnly(found, type, areas, area);
    const taken = await this.appointments.taken(
      open.map(({ practice }) => practice._id),
    );

    const results = open.flatMap((place): DoctorResult[] => {
      const { practice, doctor, branch } = place;
      const fee = practice.fees[type];
      if (!fee || !matches(place, query, area)) return [];
      const next = freeDays(
        practice,
        taken.at(practice._id),
        query.date ?? cairoDate(new Date()),
        query.date ? 1 : searchDays,
      ).find(({ times }) => times.length > 0);
      if (!next) return [];
      return [
        {
          doctor: toDoctorResponse(doctor),
          practice: toPracticeResponse(place, areas),
          fee,
          distanceKm:
            area && type === 'clinic' ? distanceKm(area, branch) : null,
          next: {
            date: next.date,
            times: next.times
              .slice(0, shownTimes)
              .map((time) => time.toISOString()),
            more: Math.max(0, next.times.length - shownTimes),
          },
        },
      ];
    });
    results.sort(orders[sort]);
    const firstOfEach = new Map<string, DoctorResult>();
    for (const result of results) {
      if (!firstOfEach.has(result.doctor.slug)) {
        firstOfEach.set(result.doctor.slug, result);
      }
    }
    return [...firstOfEach.values()];
  }

  async profile(slug: string): Promise<DoctorProfile> {
    const areas = await this.areas.activeById();
    const places = await this.doctors.listOpen({ slug });
    if (places.length === 0) throw new ApiException('doctor_not_found');
    const types: VisitType[] = [];
    for (const type of ['clinic', 'call', 'home'] as const) {
      const offered = places.filter(({ practice }) => practice.fees[type]);
      const open = await this.openOnly(offered, type, areas, null);
      if (open.length > 0) types.push(type);
    }
    return {
      doctor: toDoctorResponse(places[0].doctor),
      practices: places.map((place) => toPracticeResponse(place, areas)),
      types,
    };
  }

  async slots(
    practiceId: string,
    { from, days }: SlotsQuery,
  ): Promise<{ date: string; times: string[] }[]> {
    const { practice, doctor, branch } = await this.doctors.require(practiceId);
    if (!doctor.verified || !branch.verified || !practice.active) {
      throw new ApiException('doctor_not_found');
    }
    const taken = await this.appointments.taken([practice._id]);
    return freeDays(
      practice,
      taken.at(practice._id),
      from ?? cairoDate(new Date()),
      days,
    ).map(({ date, times }) => ({
      date,
      times: times.map((time) => time.toISOString()),
    }));
  }

  /** Leaves out practices in areas where the service is not open yet. */
  private async openOnly(
    places: FullPractice[],
    type: VisitType,
    areas: Map<string, AreaDocument>,
    /** For a home visit the service must be open where the patient is. */
    patientArea: AreaDocument | null,
  ): Promise<FullPractice[]> {
    const known = new Map<string, Promise<boolean>>();
    const isOpen = (service: string, area: string) => {
      const key = `${service} ${area}`;
      const answer =
        known.get(key) ??
        this.services
          .getPublic(service, area)
          .then(({ bookable }) => bookable)
          .catch(() => false);
      known.set(key, answer);
      return answer;
    };
    const checked = await Promise.all(
      places.map(async (place) => {
        const own = areas.get(place.branch.areaId.toString());
        const where = type === 'home' && patientArea ? patientArea : own;
        if (!where) return false;
        const answers = await Promise.all(
          servicesOf(type, place.doctor.specialty).map((service) =>
            isOpen(service, where.slug),
          ),
        );
        return answers.some(Boolean);
      }),
    );
    return places.filter((_, index) => checked[index]);
  }
}

function matches(
  { practice, doctor, branch, provider }: FullPractice,
  { type, maxFee, insurer, q }: SearchDoctors,
  area: AreaDocument | null,
): boolean {
  const isInArea =
    !area ||
    type === 'call' ||
    (type === 'home'
      ? practice.homeAreaIds.some((id) => id.equals(area._id))
      : branch.areaId.equals(area._id));
  const names = [
    doctor.nameAr,
    doctor.nameEn,
    provider.nameAr,
    provider.nameEn,
    specialties[doctor.specialty].name.ar,
    specialties[doctor.specialty].name.en,
  ].map(normalizeSearchText);
  const words = normalizeSearchText(q ?? '')
    .split(' ')
    .filter((word) => word && word !== 'د' && word !== 'dr');
  return (
    isInArea &&
    (!maxFee || practice.fees[type]! <= maxFee) &&
    (!insurer ||
      practice.insurers.some((name) => isSameInsurer(name, insurer))) &&
    words.every((word) => names.some((name) => name.includes(word)))
  );
}

const firstTime = ({ next }: DoctorResult) => Date.parse(next.times[0]);
const byTime = (a: DoctorResult, b: DoctorResult) =>
  firstTime(a) - firstTime(b);
const orders: Record<
  SearchDoctors['sort'],
  (a: DoctorResult, b: DoctorResult) => number
> = {
  earliest: byTime,
  nearest: (a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0) || byTime(a, b),
  cheapest: (a, b) => a.fee - b.fee || byTime(a, b),
};
