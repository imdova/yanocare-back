import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model, type QueryFilter } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import {
  ProvidersService,
  type BranchOfProvider,
} from '../providers/providers.service.js';
import { isLicenceValid } from '../shared/licence.js';
import { Doctor, type DoctorDocument } from './doctor.schema.js';
import type { SaveDoctor, SaveSchedule } from './doctors.schemas.js';
import { Practice, type PracticeDocument } from './practice.schema.js';

/** Everything needed to show or book one doctor at one clinic. */
export interface FullPractice extends BranchOfProvider {
  practice: PracticeDocument;
  doctor: DoctorDocument;
}

@Injectable()
export class DoctorsService {
  constructor(
    @InjectModel(Doctor.name) private readonly doctors: Model<Doctor>,
    @InjectModel(Practice.name) private readonly practices: Model<Practice>,
    private readonly providers: ProvidersService,
    private readonly areas: AreasService,
  ) {}

  listDoctors(filter: QueryFilter<Doctor> = {}): Promise<DoctorDocument[]> {
    return this.doctors.find(filter).sort({ nameAr: 1 }).exec();
  }

  /** Practices patients can book: the doctor and the clinic are both checked. */
  async listOpen(filter: QueryFilter<Doctor>): Promise<FullPractice[]> {
    const doctors = await this.listDoctors({ ...filter, verified: true });
    const found = await this.load({
      doctorId: { $in: doctors.map(({ _id }) => _id) },
      active: true,
    });
    return found.filter(({ branch }) => branch.verified);
  }

  /** Closed ones too, for the people who manage them. */
  load(filter: QueryFilter<Practice>): Promise<FullPractice[]> {
    return this.join(this.practices.find(filter).exec());
  }

  async require(id: string | Types.ObjectId): Promise<FullPractice> {
    const [found] = await this.load({ _id: new Types.ObjectId(id) });
    if (!found) throw new ApiException('doctor_not_found');
    return found;
  }

  /** Adds a doctor, or changes one. A new licence number must be checked again. */
  async saveDoctor(slug: string, input: SaveDoctor): Promise<void> {
    const { name, about, ...rest } = input;
    const known = await this.doctors.findOne({ slug });
    const values = {
      ...rest,
      nameAr: name.ar,
      nameEn: name.en,
      aboutAr: about.ar,
      aboutEn: about.en,
    };
    if (!known) {
      await this.doctors.create({ slug, ...values, verified: false });
      return;
    }
    if (known.licenceNumber !== input.licenceNumber) {
      known.set({ verified: false, closedAt: undefined });
    }
    known.set(values);
    await known.save();
  }

  async requireDoctor(slug: string): Promise<DoctorDocument> {
    const doctor = await this.doctors.findOne({ slug });
    if (!doctor) throw new ApiException('doctor_not_found');
    return doctor;
  }

  /** The licence is checked by a person. This only refuses what is missing. */
  async setVerified(slug: string, verified: boolean): Promise<void> {
    const doctor = await this.requireDoctor(slug);
    if (verified && !hasValidLicence(doctor)) {
      throw new ApiException('doctor_licence_incomplete');
    }
    doctor.set({ verified, closedAt: verified ? undefined : new Date() });
    await doctor.save();
  }

  /** Puts a doctor at a clinic, or changes the schedule there. */
  async savePractice(
    slug: string,
    branchId: string,
    schedule: SaveSchedule,
  ): Promise<void> {
    const doctor = await this.requireDoctor(slug);
    const [place] = await this.providers.listBranches({ _id: branchId });
    if (place?.provider.type !== 'clinic') {
      throw new ApiException('branch_not_found');
    }
    await this.practices.updateOne(
      { doctorId: doctor._id, branchId: place.branch._id },
      {
        $set: await this.toValues(schedule),
        // A new schedule does not bring back a doctor who stopped there.
        $setOnInsert: { active: true },
      },
      { upsert: true, runValidators: true },
    );
  }

  /** Booked visits stay as they are, and nobody books new ones. */
  async setActive(
    slug: string,
    branchId: string,
    active: boolean,
  ): Promise<void> {
    const { _id: doctorId } = await this.requireDoctor(slug);
    const { matchedCount } = await this.practices.updateOne(
      { doctorId, branchId: new Types.ObjectId(branchId) },
      { active },
    );
    if (matchedCount === 0) throw new ApiException('branch_not_found');
  }

  async saveSchedule(
    practice: PracticeDocument,
    schedule: SaveSchedule,
  ): Promise<void> {
    practice.set(await this.toValues(schedule));
    await practice.save();
  }

  private async toValues({ homeAreas, ...schedule }: SaveSchedule) {
    const areas = await Promise.all(
      homeAreas.map((slug) => this.areas.requireBySlug(slug)),
    );
    return { ...schedule, homeAreaIds: areas.map(({ _id }) => _id) };
  }

  private async join(
    rows: Promise<PracticeDocument[]>,
  ): Promise<FullPractice[]> {
    const practices = await rows;
    const [doctors, branches] = await Promise.all([
      this.listDoctors({
        _id: { $in: practices.map(({ doctorId }) => doctorId) },
      }),
      this.providers.listBranches({
        _id: { $in: practices.map(({ branchId }) => branchId) },
      }),
    ]);
    const doctorById = new Map(doctors.map((d) => [d._id.toString(), d]));
    const placeById = new Map(
      branches.map((b) => [b.branch._id.toString(), b]),
    );
    return practices.flatMap((practice) => {
      const doctor = doctorById.get(practice.doctorId.toString());
      const place = placeById.get(practice.branchId.toString());
      return doctor && place ? [{ practice, doctor, ...place }] : [];
    });
  }
}

export const hasValidLicence = (
  { licenceNumber, licenceEndsOn, licencePaper }: Doctor,
  today?: string,
): boolean =>
  isLicenceValid(
    {
      number: licenceNumber,
      endsOn: licenceEndsOn,
      hasPaper: Boolean(licencePaper),
    },
    today,
  );
