import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Model, Types } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import { UsersService } from '../auth/users.service.js';
import { Booking } from '../bookings/booking.schema.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { StatusEvent } from '../lab-scan-requests/status-event.schema.js';
import { Branch } from '../providers/branch.schema.js';
import { Provider } from '../providers/provider.schema.js';
import {
  toSafetyResponse,
  type SafetyResponse,
} from '../safety-questions/safety.response.js';
import {
  toVisitResponse,
  type VisitResponse,
} from '../visits/visit.response.js';
import { boardFilters } from './board-filters.js';
import {
  fromAppointment,
  fromBooking,
  type BoardVisit,
  type WithDates,
} from './board-visit.response.js';
import { TeamRulesService } from '../team-rules/team-rules.service.js';
import { boardViews, type BoardView } from './visit-board.schemas.js';
import {
  appointmentSteps,
  bookingSteps,
  type StepKind,
  type VisitStep,
} from './visit-steps.js';

const maxShown = 300;

export interface Board {
  counts: Record<BoardView, number>;
  visits: BoardVisit[];
}

export interface VisitDetails extends BoardVisit {
  patient: { name: string; mobile: string; isMinor: boolean };
  homeAddress: string | null;
  /** Empty for a doctor, where the price is one fee. */
  lines: VisitResponse['lines'];
  homeCollectionFee: number | null;
  /** Null for a doctor, and for a scan that asked nothing. */
  safety: SafetyResponse | null;
  /** The request it came from, such as YC-482175. */
  reference: string | null;
  steps: {
    kind: StepKind;
    at: string;
    by: 'team' | 'place' | 'patient';
    /** Only for the team. */
    name: string | null;
    note: string | null;
  }[];
}

type Place = { branch: Branch; provider?: Provider };

/** Every visit in one place for the team. It reads, and changes nothing. */
@Injectable()
export class VisitBoardService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly records: PatientRecords,
    private readonly users: UsersService,
    private readonly rules: TeamRulesService,
  ) {}

  async list(view: BoardView): Promise<Board> {
    const ofBookings = boardFilters<Booking>('visit.slotAt');
    const ofAppointments = boardFilters<Appointment>('slotAt');
    const count = async (name: BoardView) => {
      const counts = await Promise.all([
        this.model(Booking).countDocuments(ofBookings[name]),
        this.model(Appointment).countDocuments(ofAppointments[name]),
      ]);
      return [name, counts[0] + counts[1]] as const;
    };
    const [deadline, counts, bookings, appointments] = await Promise.all([
      this.rules.deadlines(),
      Promise.all(boardViews.map(count)),
      this.model(Booking)
        .find(ofBookings[view])
        .sort(view === 'done' ? { updatedAt: -1 } : { 'visit.slotAt': 1 })
        .limit(maxShown)
        .lean<WithDates<Booking>[]>(),
      this.model(Appointment)
        .find(ofAppointments[view])
        .sort(view === 'done' ? { updatedAt: -1 } : { slotAt: 1 })
        .limit(maxShown)
        .lean<WithDates<Appointment>[]>(),
    ]);
    const places = await this.placesOf(
      appointments.map(({ branchId }) => branchId),
    );
    const visits = [
      ...bookings.map((booking) => fromBooking(booking, deadline)),
      ...appointments.map((row) =>
        fromAppointment(row, places.get(row.branchId.toString()), deadline),
      ),
    ].sort(orderOf(view));
    return {
      counts: Object.fromEntries(counts) as Board['counts'],
      visits: visits.slice(0, maxShown),
    };
  }

  async get(code: string): Promise<VisitDetails> {
    const booking = await this.model(Booking)
      .findOne({ code })
      .lean<WithDates<Booking>>();
    if (booking) return this.bookingDetails(booking);
    const appointment = await this.model(Appointment)
      .findOne({ code })
      .lean<WithDates<Appointment>>();
    if (appointment) return this.appointmentDetails(appointment);
    throw new ApiException('booking_not_found');
  }

  private async bookingDetails(
    booking: WithDates<Booking>,
  ): Promise<VisitDetails> {
    const [request, events] = await Promise.all([
      this.model(LabScanRequest).findById(booking.requestId).lean(),
      this.model(StatusEvent)
        .find({ requestId: booking.requestId })
        .sort({ at: 1, _id: 1 })
        .lean(),
    ]);
    const { lines, homeCollectionFee } = toVisitResponse(booking.visit);
    return {
      ...fromBooking(booking, await this.rules.deadlines()),
      patient: await this.patientOf(
        booking.requestId,
        booking.userId,
        request?.patientId,
      ),
      homeAddress:
        homeCollectionFee === null ? null : (request?.homeAddress ?? null),
      lines,
      homeCollectionFee,
      safety: toSafetyResponse(booking.safety),
      reference: request?.reference ?? null,
      steps: await this.toSteps(bookingSteps(booking, events)),
    };
  }

  /** What the patient told the clinic stays with the clinic. */
  private async appointmentDetails(
    row: WithDates<Appointment>,
  ): Promise<VisitDetails> {
    const places = await this.placesOf([row.branchId]);
    return {
      ...fromAppointment(
        row,
        places.get(row.branchId.toString()),
        await this.rules.deadlines(),
      ),
      patient: await this.patientOf(row._id, row.userId, row.patientId),
      homeAddress: row.homeAddress ?? null,
      lines: [],
      homeCollectionFee: null,
      safety: null,
      reference: null,
      steps: await this.toSteps(appointmentSteps(row.events)),
    };
  }

  private async patientOf(
    sentId: Types.ObjectId,
    userId: Types.ObjectId,
    patientId?: Types.ObjectId,
  ): Promise<VisitDetails['patient']> {
    const [minors, names, mobiles] = await Promise.all([
      this.records.forMinors([sentId]),
      this.records.namesOf(patientId ? [patientId] : []),
      this.users.mobilesOf([userId]),
    ]);
    return {
      name: names.get(String(patientId)) ?? '',
      mobile: mobiles.get(userId.toString()) ?? '',
      isMinor: minors.has(sentId.toString()),
    };
  }

  private async toSteps(steps: VisitStep[]): Promise<VisitDetails['steps']> {
    const actors = await this.users.actorsOf(
      steps.map(({ actorUserId }) => actorUserId),
    );
    return steps.map(({ kind, at, actorUserId, note }) => ({
      kind,
      at: at.toISOString(),
      ...actors(actorUserId),
      note,
    }));
  }

  private async placesOf(ids: Types.ObjectId[]): Promise<Map<string, Place>> {
    const branches = await this.model(Branch)
      .find({ _id: { $in: ids } })
      .lean();
    const providers = await this.model(Provider)
      .find({ _id: { $in: branches.map(({ providerId }) => providerId) } })
      .lean();
    return new Map(
      branches.map((branch) => [
        branch._id.toString(),
        {
          branch,
          provider: providers.find(({ _id }) => _id.equals(branch.providerId)),
        },
      ]),
    );
  }

  private model<T>(entity: new () => T): Model<T> {
    return this.connection.model<T>(entity.name);
  }
}

/** The longest wait first, then by the clock, and finished visits backwards. */
function orderOf(view: BoardView) {
  return (a: BoardVisit, b: BoardVisit): number => {
    if (view === 'done') return b.since.localeCompare(a.since);
    const key = view === 'place' || view === 'patient' ? 'since' : 'slotAt';
    return a[key].localeCompare(b[key]);
  };
}
