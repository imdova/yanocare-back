import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Types } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import { DoctorQuestion } from '../doctor-questions/doctor-question.schema.js';
import { Dispute, type DisputeReason } from '../finance/dispute.schema.js';
import { isGuardianConsent } from '../lab-scan-requests/health-consent.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { MedicineOrder } from '../medicine-orders/medicine-order.schema.js';
import { QuoteRequest } from '../written-quotes/quote-request.schema.js';
import type { ViewReason } from './file-view.schema.js';
import { FileViewsService, openFor } from './file-views.service.js';
import { PatientFinder } from './patient-finder.service.js';
import type { OpenFile } from './patient-files.schemas.js';
import {
  fromAppointment,
  fromOrder,
  fromQuestion,
  fromQuote,
  fromRequest,
  type PatientItem,
} from './patient-items.js';

const recentShown = 6;

export interface RecentFile {
  id: string;
  name: string | null;
  reason: ViewReason;
  at: string;
}

export interface PatientFile {
  id: string;
  name: string | null;
  mobile: string;
  since: string;
  /** Why this person opened it, and until when it stays open. */
  opened: { reason: ViewReason; text: string | null; until: string };
  people: { name: string; relation: 'self' | 'family' }[];
  /** Everything they sent, newest first. */
  items: (Omit<PatientItem, 'at' | 'slotAt' | 'patientId'> & {
    at: string;
    slotAt: string | null;
    person: string | null;
  })[];
  /** The newest answer about using health data. */
  /** The last one. `asGuardian` when it was for someone under 18. */
  consent: { given: boolean; at: string; asGuardian: boolean } | null;
  reviews: {
    code: string;
    place: LocalizedText;
    rating: number;
    comment: string;
    at: string;
  }[];
  complaints: { code: string; reason: DisputeReason; openedAt: string }[];
  /** Null for everyone but administrators. */
  views:
    | {
        name: string | null;
        reason: ViewReason;
        text: string | null;
        at: string;
      }[]
    | null;
}

/** One patient, for the colleague who is talking to them. It changes nothing. */
@Injectable()
export class PatientFilesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly finder: PatientFinder,
    private readonly views: FileViewsService,
    private readonly records: PatientRecords,
    private readonly bookings: BookingsRepository,
    private readonly users: UsersService,
  ) {}

  async recent(actorUserId: Types.ObjectId): Promise<RecentFile[]> {
    const views = await this.views.recentBy(actorUserId, recentShown);
    const names = await this.finder.namesOf(
      views.map(({ patientUserId }) => patientUserId),
    );
    return views.flatMap(({ patientUserId, reason, at }) => {
      const id = patientUserId.toString();
      const name = names.get(id);
      // An erased account keeps its log, and has no file to go back to.
      return name ? [{ id, name, reason, at: at.toISOString() }] : [];
    });
  }

  async open(
    actorUserId: Types.ObjectId,
    id: Types.ObjectId,
    why: OpenFile,
  ): Promise<void> {
    if (!(await this.finder.find(id))) throw new ApiException('not_found');
    await this.views.record(actorUserId, id, why);
  }

  async get(actor: UserDocument, id: Types.ObjectId): Promise<PatientFile> {
    const view = await this.views.requireOpen(actor._id, id);
    const user = await this.finder.find(id);
    if (!user) throw new ApiException('not_found');
    const [names, people, items, consents, reviews] = await Promise.all([
      this.finder.namesOf([id]),
      this.records.everyone(id),
      this.itemsOf(id),
      this.records.allConsents(id),
      this.reviewsOf(id),
    ]);
    const consent = consents.find(({ purpose }) => purpose === 'health_data');
    return {
      id: id.toString(),
      name: names.get(id.toString()) ?? null,
      mobile: user.mobile ?? '',
      since: user.createdAt.toISOString(),
      opened: {
        reason: view.reason,
        text: view.text ?? null,
        until: new Date(view.at.getTime() + openFor).toISOString(),
      },
      people: people.map(({ name, relation }) => ({ name, relation })),
      items,
      consent: consent
        ? {
            given: !consent.withdrawn,
            at: consent.givenAt.toISOString(),
            asGuardian: isGuardianConsent(consent.textVersion),
          }
        : null,
      ...reviews,
      views: actor.roles.includes('admin') ? await this.viewsOf(id) : null,
    };
  }

  private async itemsOf(userId: Types.ObjectId): Promise<PatientFile['items']> {
    const list = <T>({ name }: { name: string }) =>
      this.connection.model<T>(name).find({ userId }).lean<T[]>();
    const [requests, appointments, orders, quotes, questions] =
      await Promise.all([
        this.records.allRequests(userId),
        list<Appointment>(Appointment),
        list<MedicineOrder>(MedicineOrder),
        list<QuoteRequest>(QuoteRequest),
        list<DoctorQuestion>(DoctorQuestion),
      ]);
    const patientDecides = await this.bookings.withNewTime(
      requests.map(({ _id }) => _id),
    );
    const names = await this.records.namesOf([
      ...requests.map(({ patientId }) => patientId),
      ...[...appointments, ...orders, ...quotes].map(
        ({ patientId }) => patientId,
      ),
    ]);
    return [
      ...requests.map((row) =>
        fromRequest(row, patientDecides.has(row._id.toString())),
      ),
      ...appointments.map(fromAppointment),
      ...orders.map(fromOrder),
      ...quotes.map(fromQuote),
      ...questions.map(fromQuestion),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .map(({ at, slotAt, patientId, ...item }) => ({
        ...item,
        at: at.toISOString(),
        slotAt: slotAt?.toISOString() ?? null,
        person: patientId ? (names.get(patientId) ?? null) : null,
      }));
  }

  private async reviewsOf(
    userId: Types.ObjectId,
  ): Promise<Pick<PatientFile, 'reviews' | 'complaints'>> {
    const [bookings, appointments] = await Promise.all([
      this.bookings.listForUser(userId),
      this.connection
        .model<Appointment>(Appointment.name)
        .find({ userId, review: { $exists: true } })
        .lean(),
    ]);
    const disputes = await this.connection
      .model<Dispute>(Dispute.name)
      .find({
        bookingId: { $in: bookings.map(({ _id }) => _id) },
        resolvedAt: null,
      })
      .lean();
    return {
      reviews: [
        ...bookings.map(({ code, review, visit }) => ({
          code,
          review,
          place: { ar: visit.providerAr, en: visit.providerEn },
        })),
        ...appointments.map(({ code, review, doctorAr, doctorEn }) => ({
          code,
          review,
          place: { ar: doctorAr, en: doctorEn },
        })),
      ]
        .flatMap(({ code, review, place }) =>
          review
            ? [
                {
                  code,
                  place,
                  rating: review.rating,
                  comment: review.comment,
                  at: review.at.toISOString(),
                },
              ]
            : [],
        )
        .sort((a, b) => b.at.localeCompare(a.at)),
      complaints: disputes.map(({ code, reason, openedAt }) => ({
        code,
        reason,
        openedAt: openedAt.toISOString(),
      })),
    };
  }

  private async viewsOf(
    id: Types.ObjectId,
  ): Promise<NonNullable<PatientFile['views']>> {
    const views = await this.views.of(id);
    const actors = await this.users.actorsOf(
      views.map(({ actorUserId }) => actorUserId),
    );
    return views.map(({ actorUserId, reason, text, at }) => ({
      name: actors(actorUserId).name,
      reason,
      text: text ?? null,
      at: at.toISOString(),
    }));
  }
}
