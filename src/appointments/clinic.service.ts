import { Injectable } from '@nestjs/common';
import { Types, type QueryFilter } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import {
  toScheduleResponse,
  type ScheduleResponse,
} from '../doctors/doctor.response.js';
import { DoctorsService } from '../doctors/doctors.service.js';
import type { SaveSchedule } from '../doctors/doctors.schemas.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';
import {
  toClinicResponse,
  type ClinicAppointmentResponse,
} from './appointment.response.js';
import type { Appointment } from './appointment.schema.js';
import { AppointmentsRepository } from './appointments.repository.js';
import type { ClinicTab } from './appointments.schemas.js';

export interface ClinicResponse {
  schedules: ScheduleResponse[];
  counts: Record<'new' | 'today' | 'upcoming', number>;
  appointments: ClinicAppointmentResponse[];
}

/** What a clinic sees: its own branches, and nothing else. */
@Injectable()
export class ClinicService {
  constructor(
    private readonly appointments: AppointmentsRepository,
    private readonly doctors: DoctorsService,
    private readonly records: PatientRecords,
    private readonly users: UsersService,
    private readonly areas: AreasService,
  ) {}

  async open(
    { branchIds }: UserDocument,
    tab: ClinicTab,
    practiceId?: string,
  ): Promise<ClinicResponse> {
    const places = await this.doctors.load({ branchId: { $in: branchIds } });
    const own: QueryFilter<Appointment> = {
      branchId: { $in: branchIds },
      ...(practiceId && { practiceId: new Types.ObjectId(practiceId) }),
    };
    const filters = tabFilters();
    const count = (name: ClinicTab) =>
      this.appointments.count({ ...own, ...filters[name] });
    const [rows, waiting, today, upcoming, areas] = await Promise.all([
      this.appointments.list(
        { ...own, ...filters[tab] },
        tab === 'new' ? { askedAt: 1 } : { slotAt: tab === 'done' ? -1 : 1 },
      ),
      count('new'),
      count('today'),
      count('upcoming'),
      this.areas.activeById(),
    ]);
    const [names, mobiles, minors] = await Promise.all([
      this.records.namesOf(rows.map(({ patientId }) => patientId)),
      this.users.mobilesOf(rows.map(({ userId }) => userId)),
      this.records.forMinors(rows.map(({ _id }) => _id)),
    ]);
    const placeOf = new Map(
      places.map((place) => [place.practice._id.toString(), place]),
    );
    return {
      schedules: places.map((place) => toScheduleResponse(place, areas)),
      counts: { new: waiting, today, upcoming },
      appointments: rows.map((row) =>
        toClinicResponse(row, placeOf.get(row.practiceId.toString()), {
          name: names.get(row.patientId.toString()) ?? '',
          mobile: mobiles.get(row.userId.toString()) ?? '',
          isMinor: minors.has(row._id.toString()),
        }),
      ),
    };
  }

  async schedules({ branchIds }: UserDocument): Promise<ScheduleResponse[]> {
    const [places, areas] = await Promise.all([
      this.doctors.load({ branchId: { $in: branchIds } }),
      this.areas.activeById(),
    ]);
    return places.map((place) => toScheduleResponse(place, areas));
  }

  /** Appointments already booked stay as they are. */
  async saveSchedule(
    { branchIds, roles }: UserDocument,
    practiceId: string,
    schedule: SaveSchedule,
  ): Promise<void> {
    const { practice } = await this.doctors.require(practiceId);
    const isOwn = branchIds.some((id) => id.equals(practice.branchId));
    if (roles.includes('provider') && !isOwn) {
      throw new ApiException('doctor_not_found');
    }
    await this.doctors.saveSchedule(practice, schedule);
  }
}

function tabFilters(): Record<ClinicTab, QueryFilter<Appointment>> {
  const today = cairoDate(new Date());
  const tomorrow = cairoInstant(addDays(today, 1), '00:00');
  return {
    new: { status: 'awaiting' },
    // Anything left open from earlier days still needs an answer.
    today: { status: 'confirmed', slotAt: { $lt: tomorrow } },
    upcoming: { status: 'confirmed', slotAt: { $gte: tomorrow } },
    done: { status: { $in: ['completed', 'no_show'] } },
  };
}
