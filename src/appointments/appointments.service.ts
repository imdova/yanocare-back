import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import type { BookingFeedback, Review } from '../bookings/bookings.schemas.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import {
  DoctorsService,
  type FullPractice,
} from '../doctors/doctors.service.js';
import { isFree } from '../doctors/free-slots.js';
import { servicesOf } from '../doctors/specialties.js';
import { healthConsentFor } from '../lab-scan-requests/health-consent.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { termsVersion } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import {
  PatientNotifier,
  type PatientMessage,
} from '../notifications/patient-notifier.js';
import { PlaceNotifier } from '../notifications/place-notifier.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { ownReview } from '../reviews/own-review.js';
import { cairoDate, isBookableDate } from '../shared/cairo-date.js';
import {
  canGiveFeedback,
  moveTo,
  requireItsDay,
  requireStatus,
} from './appointment-flow.js';
import type { AppointmentDocument } from './appointment.schema.js';
import { AppointmentsRepository } from './appointments.repository.js';
import type { CreateAppointment } from './appointments.schemas.js';

interface PatientAction {
  userId: Types.ObjectId;
  code: string;
}
interface ClinicAction {
  actor: UserDocument;
  code: string;
}

@Injectable()
export class AppointmentsService implements OnModuleInit {
  constructor(
    private readonly appointments: AppointmentsRepository,
    private readonly doctors: DoctorsService,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly records: PatientRecords,
    private readonly patientNotifier: PatientNotifier,
    private readonly placeNotifier: PlaceNotifier,
    private readonly personalData: PersonalData,
  ) {}

  onModuleInit(): void {
    this.personalData.add({
      name: 'appointments',
      export: async (userId) =>
        (await this.list(userId)).map((appointment) => ({
          code: appointment.code,
          doctor: appointment.doctorAr,
          type: appointment.type,
          at: appointment.slotAt,
          fee: appointment.fee,
          status: appointment.status,
          homeAddress: appointment.homeAddress ?? null,
          reason: appointment.reason ?? null,
          feedback: appointment.feedback ?? null,
          review: ownReview(appointment.review),
        })),
      erase: (userId) => this.erase(userId),
      sent: {
        list: async (userId) =>
          (await this.list(userId)).map((row) => ({
            id: row._id.toString(),
            kind: 'doctor',
            reference: row.code,
            patientId: row.patientId.toString(),
            isOpen: isOpen(row),
          })),
        withdraw: async (userId, id) => {
          const row = await this.appointments.findOne({ userId, _id: id });
          if (!row) throw new ApiException('appointment_not_found');
          await this.cancelIfOpen(userId, row);
          await this.appointments.eraseWords({ userId, _id: id });
        },
      },
    });
  }

  list(userId: Types.ObjectId): Promise<AppointmentDocument[]> {
    return this.appointments.list({ userId }, { slotAt: -1 });
  }

  async get({ userId, code }: PatientAction): Promise<AppointmentDocument> {
    const found = await this.appointments.findOne({ userId, code });
    if (!found) throw new ApiException('appointment_not_found');
    return found;
  }

  /** Sending the same form again returns the first appointment. */
  async book(
    userId: Types.ObjectId,
    input: CreateAppointment,
  ): Promise<AppointmentDocument> {
    const { submissionId, type, patient } = input;
    const earlier = await this.appointments.findOne({ userId, submissionId });
    if (earlier) return earlier;

    const found = await this.doctors.require(input.practiceId);
    const { practice, doctor, branch } = found;
    await this.requireOpen(found, input);
    const fee = practice.fees[type];
    // The clinic changed its price after the patient opened the page.
    if (fee !== input.fee) throw new ApiException('request_changed');
    const slotAt = new Date(input.slotAt);
    await this.requireFree(found, slotAt);

    const now = new Date();
    const saved = await this.appointments.create(
      async (session) => ({
        userId,
        submissionId,
        patientId: (await this.records.savePerson(userId, patient, session))
          ._id,
        practiceId: practice._id,
        branchId: branch._id,
        doctorSlug: doctor.slug,
        doctorAr: doctor.nameAr,
        doctorEn: doctor.nameEn,
        type,
        fee,
        slotAt,
        holdsSlot: true,
        homeAddress: type === 'home' ? input.homeAddress : undefined,
        reason: input.reason || undefined,
        locale: input.locale,
        status: 'awaiting' as const,
        askedAt: now,
        events: [{ to: 'awaiting' as const, actorUserId: userId, at: now }],
      }),
      (appointment, session) =>
        this.records.recordConsents(
          {
            userId,
            patientId: appointment.patientId,
            requestId: appointment._id,
          },
          [
            {
              purpose: 'health_data',
              textVersion: healthConsentFor(patient),
            },
            { purpose: 'terms', textVersion: termsVersion },
          ],
          session,
        ),
    );
    await this.placeNotifier.newRequest(branch._id, '/clinic');
    return saved;
  }

  /** The clinic must agree again, because it is a new time. */
  async reschedule(action: PatientAction, slotAt: Date): Promise<void> {
    const appointment = await this.get(action);
    await this.requireFree(
      await this.doctors.require(appointment.practiceId),
      slotAt,
    );
    const changed = await this.appointments.change(action, (row) => {
      requireStatus(row, 'awaiting', 'confirmed');
      row.slotAt = slotAt;
      row.proposedSlotAt = undefined;
      row.askedAt = new Date();
      moveTo(row, 'awaiting', action.userId, 'patient chose another time');
    });
    await this.placeNotifier.newRequest(changed.branchId, '/clinic');
  }

  /** The clinic already agreed to the time it offered. */
  async acceptTime(action: PatientAction, slotAt: Date): Promise<void> {
    await this.appointments.change(action, (row) => {
      if (row.status === 'confirmed' && +row.slotAt === +slotAt) return;
      requireStatus(row, 'awaiting');
      if (+(row.proposedSlotAt ?? 0) !== +slotAt || +slotAt <= Date.now()) {
        throw new ApiException('request_changed');
      }
      row.slotAt = slotAt;
      row.proposedSlotAt = undefined;
      moveTo(row, 'confirmed', action.userId, 'patient accepted the new time');
    });
  }

  async cancel(action: PatientAction): Promise<void> {
    await this.appointments.change(action, (row) => {
      if (row.status === 'cancelled') return;
      requireStatus(row, 'awaiting', 'confirmed');
      moveTo(row, 'cancelled', action.userId, 'patient cancelled');
    });
  }

  async giveFeedback(
    action: PatientAction,
    { visited, priceMatched }: BookingFeedback,
  ): Promise<void> {
    await this.appointments.change(action, (row) => {
      if (!canGiveFeedback(row)) throw new ApiException('request_changed');
      row.feedback = { visited, priceMatched, at: new Date() };
    });
  }

  async review(
    action: PatientAction,
    { rating, comment }: Review,
  ): Promise<void> {
    await this.appointments.change(action, (row) => {
      requireStatus(row, 'completed');
      if (row.review) throw new ApiException('request_changed');
      row.review = { rating, comment, at: new Date() };
    });
  }

  /** The clinic agreed to this time and price. */
  async confirm(action: ClinicAction): Promise<void> {
    await this.changeAsClinic(
      action,
      () => 'confirmed',
      (row, actorId) => {
        requireStatus(row, 'awaiting');
        if (+row.slotAt <= Date.now()) throw new ApiException('slot_invalid');
        row.proposedSlotAt = undefined;
        moveTo(row, 'confirmed', actorId);
      },
    );
  }

  async propose(action: ClinicAction, slotAt: Date): Promise<void> {
    if (!isBookableDate(cairoDate(slotAt)) || +slotAt <= Date.now()) {
      throw new ApiException('slot_invalid');
    }
    await this.changeAsClinic(
      action,
      () => 'new_time',
      (row, actorId) => {
        requireStatus(row, 'awaiting');
        row.proposedSlotAt = slotAt;
        moveTo(row, 'awaiting', actorId, 'another time offered');
      },
    );
  }

  /** Before the clinic agreed it declines, and after that it cancels. */
  async decline(action: ClinicAction, reason: string): Promise<void> {
    let message: PatientMessage = 'appointment_declined';
    await this.changeAsClinic(
      action,
      () => message,
      (row, actorId) => {
        requireStatus(row, 'awaiting', 'confirmed');
        if (row.status === 'confirmed') message = 'appointment_cancelled';
        row.proposedSlotAt = undefined;
        moveTo(row, 'declined', actorId, reason);
      },
    );
  }

  async arrive(action: ClinicAction): Promise<void> {
    await this.changeAsClinic(action, null, (row, actorId) => {
      requireItsDay(row);
      row.arrivedAt ??= new Date();
      moveTo(row, 'confirmed', actorId, 'arrived');
    });
  }

  async finish(
    action: ClinicAction,
    outcome: 'completed' | 'no_show',
  ): Promise<void> {
    await this.changeAsClinic(action, null, (row, actorId) => {
      requireItsDay(row);
      moveTo(row, outcome, actorId);
    });
  }

  /** Operations may act for any clinic. A clinic acts for its own branches. */
  private asClinic({ actor, code }: ClinicAction) {
    return {
      code,
      branchIds: actor.roles.includes('provider') ? actor.branchIds : undefined,
    };
  }

  private async changeAsClinic(
    action: ClinicAction,
    message: (() => PatientMessage) | null,
    work: (row: AppointmentDocument, actorId: Types.ObjectId) => void,
  ): Promise<void> {
    const { userId, locale, code } = await this.appointments.change(
      this.asClinic(action),
      (row) => work(row, action.actor._id),
    );
    if (!message) return;
    await this.patientNotifier.tell(
      { userId, locale, path: `/account/appointments/${code}` },
      message(),
    );
  }

  /** Both people and places are checked, and the service is open there. */
  private async requireOpen(
    { doctor, branch, practice }: FullPractice,
    { type, area }: CreateAppointment,
  ): Promise<void> {
    if (!doctor.verified || !branch.verified || !practice.active) {
      throw new ApiException('doctor_not_found');
    }
    const where =
      type === 'home'
        ? await this.areas.requireBySlug(area!)
        : (await this.areas.activeById()).get(branch.areaId.toString());
    const goesThere =
      type !== 'home' ||
      practice.homeAreaIds.some((id) => id.equals(where!._id));
    const states = await Promise.all(
      servicesOf(type, doctor.specialty).map((slug) =>
        this.services
          .getPublic(slug, where?.slug)
          .catch(() => ({ bookable: false })),
      ),
    );
    if (!where || !goesThere || !states.some(({ bookable }) => bookable)) {
      throw new ApiException('service_not_open');
    }
  }

  private async requireFree(
    { practice }: FullPractice,
    slotAt: Date,
  ): Promise<void> {
    const taken = (await this.appointments.taken([practice._id])).at(
      practice._id,
    );
    if (!isBookableDate(cairoDate(slotAt))) {
      throw new ApiException('slot_invalid');
    }
    if (!isFree(practice, taken, slotAt)) throw new ApiException('slot_taken');
  }

  private async erase(userId: Types.ObjectId): Promise<void> {
    for (const row of await this.list(userId)) {
      await this.cancelIfOpen(userId, row);
    }
    await this.appointments.eraseWords({ userId });
  }

  private async cancelIfOpen(
    userId: Types.ObjectId,
    row: AppointmentDocument,
  ): Promise<void> {
    if (isOpen(row)) await this.cancel({ userId, code: row.code });
  }
}

const isOpen = ({ status }: AppointmentDocument) =>
  status === 'awaiting' || status === 'confirmed';
