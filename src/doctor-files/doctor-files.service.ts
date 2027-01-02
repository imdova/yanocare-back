import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import { AreasService } from '../areas/areas.service.js';
import type { AuditAction } from '../audit/audit-log.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../auth/users.service.js';
import {
  toDoctorResponse,
  toScheduleResponse,
  type DoctorResponse,
  type ScheduleResponse,
} from '../doctors/doctor.response.js';
import type { Doctor, DoctorDocument } from '../doctors/doctor.schema.js';
import {
  DoctorsService,
  type FullPractice,
} from '../doctors/doctors.service.js';
import { readFileName } from '../infrastructure/files/file-name.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { PrivateUploads } from '../lab-scan-requests/private-uploads.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { doctorSteps, type DoctorStep } from './doctor-steps.js';

export interface DoctorRow extends Pick<
  DoctorResponse,
  'slug' | 'name' | 'rank' | 'specialty'
> {
  state: 'open' | 'closed' | 'review';
  steps: DoctorStep[];
  /** YYYY-MM-DD. */
  licenceEndsOn: string | null;
  /** Where the doctor works now. */
  clinics: {
    branchId: string;
    provider: LocalizedText;
    branch: LocalizedText;
  }[];
  /** Only the team sees it. */
  rating: { average: number; count: number } | null;
}

export interface DoctorClinic extends Omit<
  ScheduleResponse,
  'doctor' | 'isOpen'
> {
  /** Still works here. */
  active: boolean;
  /** The branch itself is shown to patients. */
  isBranchOpen: boolean;
  /** Visits ahead, asked for or confirmed. */
  upcoming: number;
}

export interface DoctorFile extends Omit<DoctorRow, 'clinics'>, DoctorResponse {
  licenceNumber: string;
  licencePaper: { name: string; size: number; addedAt: Date } | null;
  clinics: DoctorClinic[];
  /** The name is null when the clinic did it. */
  changes: { action: AuditAction; at: Date; by: string | null }[];
}

const shownChanges = 10;

/** Everything the team keeps about a doctor, and what is still missing. */
@Injectable()
export class DoctorFilesService {
  constructor(
    @InjectModel(Appointment.name)
    private readonly appointments: Model<Appointment>,
    private readonly doctors: DoctorsService,
    private readonly areas: AreasService,
    private readonly reviews: ReviewsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly uploads: PrivateUploads,
  ) {}

  async list(): Promise<DoctorRow[]> {
    const [doctors, practices, ratings] = await Promise.all([
      this.doctors.listDoctors(),
      this.doctors.load({}),
      this.ratings(),
    ]);
    return doctors.map((doctor) =>
      toRow(
        doctor,
        practices.filter((found) => found.doctor._id.equals(doctor._id)),
        ratings,
      ),
    );
  }

  async get(slug: string): Promise<DoctorFile> {
    const doctor = await this.doctors.requireDoctor(slug);
    const practices = await this.doctors.load({ doctorId: doctor._id });
    const practiceIds = practices.map(({ practice }) => practice._id);
    const [areas, ratings, upcoming, entries] = await Promise.all([
      this.areas.activeById(),
      this.ratings(),
      this.upcoming(practiceIds),
      this.audit.list(slug, ...practiceIds.map(String)),
    ]);
    const latest = entries.slice(0, shownChanges);
    const actors = await this.users.actorsOf(
      latest.map(({ actorUserId }) => actorUserId),
    );
    const { licencePaper: paper } = doctor;
    return {
      ...toDoctorResponse(doctor),
      ...toRow(doctor, practices, ratings),
      about: { ar: doctor.aboutAr, en: doctor.aboutEn },
      licenceNumber: doctor.licenceNumber,
      licencePaper: paper
        ? { name: paper.name, size: paper.size, addedAt: paper.addedAt }
        : null,
      clinics: practices.map((found) => {
        const {
          doctor: _,
          isOpen: __,
          ...schedule
        } = toScheduleResponse(found, areas);
        return {
          ...schedule,
          active: found.practice.active,
          isBranchOpen: found.branch.verified,
          upcoming: upcoming.get(schedule.id) ?? 0,
        };
      }),
      changes: latest.map(({ action, at, actorUserId }) => ({
        action,
        at,
        by: actors(actorUserId).name,
      })),
    };
  }

  /** The one before it is removed once the new one is saved. */
  async saveLicence(
    slug: string,
    file: { buffer: Buffer; originalname: string },
  ): Promise<void> {
    const doctor = await this.doctors.requireDoctor(slug);
    const earlier = doctor.licencePaper;
    await this.uploads.keepFor([file.buffer], async ([stored]) => {
      doctor.set({
        licencePaper: {
          ...stored,
          name: readFileName(file.originalname),
          addedAt: new Date(),
        },
      });
      await doctor.save();
    });
    if (earlier) await this.uploads.remove([earlier]);
  }

  async openLicence(slug: string): Promise<{ content: Buffer; type: string }> {
    const { licencePaper } = await this.doctors.requireDoctor(slug);
    if (!licencePaper) throw new ApiException('not_found');
    const content = await this.uploads.read(licencePaper);
    return { content, type: licencePaper.type };
  }

  private async ratings(): Promise<Map<string, DoctorRow['rating']>> {
    return new Map(
      (await this.reviews.places()).map(({ place, average, count }) => [
        place,
        { average, count },
      ]),
    );
  }

  private async upcoming(ids: Types.ObjectId[]): Promise<Map<string, number>> {
    const rows = await this.appointments.aggregate<{
      _id: Types.ObjectId;
      count: number;
    }>([
      {
        $match: {
          practiceId: { $in: ids },
          status: { $in: ['awaiting', 'confirmed'] },
          slotAt: { $gte: new Date() },
        },
      },
      { $group: { _id: '$practiceId', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map(({ _id, count }) => [_id.toString(), count]));
  }
}

function toRow(
  doctor: DoctorDocument,
  practices: FullPractice[],
  ratings: Map<string, DoctorRow['rating']>,
): DoctorRow {
  const { slug, name, rank, specialty } = toDoctorResponse(doctor);
  return {
    slug,
    name,
    rank,
    specialty,
    state: stateOf(doctor),
    steps: doctorSteps(
      doctor,
      practices.map(({ practice }) => practice),
    ),
    licenceEndsOn: doctor.licenceEndsOn ?? null,
    clinics: practices
      .filter(({ practice }) => practice.active)
      .map(({ branch, provider }) => ({
        branchId: branch._id.toString(),
        provider: { ar: provider.nameAr, en: provider.nameEn },
        branch: { ar: branch.nameAr, en: branch.nameEn },
      })),
    rating: ratings.get(slug) ?? null,
  };
}

function stateOf({ verified, closedAt }: Doctor): DoctorRow['state'] {
  if (verified) return 'open';
  return closedAt ? 'closed' : 'review';
}
