import type { AreaDocument } from '../areas/area.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { Doctor, DoctorDocument } from './doctor.schema.js';
import type { FullPractice } from './doctors.service.js';
import type { Practice } from './practice.schema.js';
import { specialties } from './specialties.js';

export interface DoctorResponse extends Pick<
  Doctor,
  'slug' | 'rank' | 'gender' | 'languages'
> {
  name: LocalizedText;
  specialty: { slug: string; name: LocalizedText };
  about: LocalizedText;
}

export function toDoctorResponse(doctor: DoctorDocument): DoctorResponse {
  const { slug, rank, gender, languages, specialty } = doctor;
  return {
    slug,
    rank,
    gender,
    languages,
    name: { ar: doctor.nameAr, en: doctor.nameEn },
    specialty: { slug: specialty, name: specialties[specialty].name },
    about: { ar: doctor.aboutAr, en: doctor.aboutEn || doctor.aboutAr },
  };
}

export interface PracticeResponse extends Pick<
  Practice,
  'followUpDays' | 'insurers'
> {
  id: string;
  provider: LocalizedText;
  branch: LocalizedText;
  address: LocalizedText;
  area: { slug: string; name: LocalizedText } | null;
  location: { latitude: number; longitude: number };
  /** Whole piastres. `null` means not offered here. */
  fees: Record<'clinic' | 'call' | 'home', number | null>;
  homeAreas: string[];
}

export function toPracticeResponse(
  { practice, branch, provider }: FullPractice,
  areas: Map<string, AreaDocument>,
): PracticeResponse {
  const area = areas.get(branch.areaId.toString());
  const { clinic, call, home } = practice.fees;
  return {
    id: practice._id.toString(),
    provider: { ar: provider.nameAr, en: provider.nameEn },
    branch: { ar: branch.nameAr, en: branch.nameEn },
    address: { ar: branch.addressAr, en: branch.addressEn },
    area: area
      ? { slug: area.slug, name: { ar: area.nameAr, en: area.nameEn } }
      : null,
    location: { latitude: branch.latitude, longitude: branch.longitude },
    fees: { clinic: clinic ?? null, call: call ?? null, home: home ?? null },
    followUpDays: practice.followUpDays,
    insurers: practice.insurers,
    homeAreas: practice.homeAreaIds.flatMap(
      (id) => areas.get(id.toString())?.slug ?? [],
    ),
  };
}

/** For the people who manage the schedule. */
export interface ScheduleResponse extends PracticeResponse {
  branchId: string;
  doctor: DoctorResponse;
  hours: { day: number; from: string; to: string }[];
  minutesPerVisit: number;
  daysOff: string[];
  /** The licence was checked, and the doctor still works here. */
  isOpen: boolean;
}

export function toScheduleResponse(
  found: FullPractice,
  areas: Map<string, AreaDocument>,
): ScheduleResponse {
  const { hours, minutesPerVisit, daysOff } = found.practice;
  return {
    ...toPracticeResponse(found, areas),
    branchId: found.branch._id.toString(),
    doctor: toDoctorResponse(found.doctor),
    hours: hours.map(({ day, from, to }) => ({ day, from, to })),
    minutesPerVisit,
    daysOff,
    isOpen: found.doctor.verified && found.practice.active,
  };
}
