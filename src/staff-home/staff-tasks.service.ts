import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Model, QueryFilter } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import type { StaffRole } from '../auth/staff-accounts.service.js';
import { Booking } from '../bookings/booking.schema.js';
import { Doctor } from '../doctors/doctor.schema.js';
import { DoctorQuestion } from '../doctor-questions/doctor-question.schema.js';
import { Enquiry } from '../enquiries/enquiry.schema.js';
import { waitsForCall } from '../enquiries/enquiry-turns.js';
import { Dispute } from '../finance/dispute.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { MedicineOrder } from '../medicine-orders/medicine-order.schema.js';
import { BranchPrice } from '../prices/branch-price.schema.js';
import { freshSince } from '../prices/prices.service.js';
import { Provider } from '../providers/provider.schema.js';
import { addDays, cairoDate } from '../shared/cairo-date.js';
import { Branch } from '../providers/branch.schema.js';
import {
  ServiceInterest,
  withStatus,
} from '../service-interests/service-interest.schema.js';
import { weakReview } from '../reviews/weak-review.js';
import { QuoteRequest } from '../written-quotes/quote-request.schema.js';
import { waitsForTeam } from '../written-quotes/quote-turns.js';

export const taskKeys = [
  'requests',
  'orders',
  'quotes',
  'questions',
  'enquiries',
  'interests',
  'visits',
  'appointments',
  'reviews',
  'prices',
  'disputes',
  'branches',
  'licences',
  'doctors',
  'doctorLicences',
] as const;
export type TaskKey = (typeof taskKeys)[number];

export interface StaffTask {
  key: TaskKey;
  count: number;
  /** How long the oldest one has waited. Null when nothing waits. */
  since: string | null;
}

/** Without a proposed time, which waits for the patient instead. */
const placeTurn = { status: 'awaiting', proposedSlotAt: null } as const;

const endsSoon = () => ({
  licenceEndsOn: { $lte: addDays(cairoDate(new Date()), 30) },
});

const operations: StaffRole[] = ['operations', 'admin'];
const finance: StaffRole[] = ['finance', 'admin'];

/** What waits for each role, so nobody has to open every page to find out. */
@Injectable()
export class StaffTasksService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  list(role: StaffRole): Promise<StaffTask[]> {
    return Promise.all([
      ...(operations.includes(role) ? this.operationsTasks() : []),
      ...(finance.includes(role)
        ? [this.task('disputes', Dispute, { resolvedAt: null }, 'openedAt')]
        : []),
      ...(role === 'admin'
        ? [
            this.task('branches', Branch, { verified: false, closedAt: null }),
            // These are about a date ahead, so nobody has waited.
            this.task('licences', Provider, endsSoon(), null),
            this.task('doctorLicences', Doctor, endsSoon(), null),
            this.task('doctors', Doctor, { verified: false, closedAt: null }),
          ]
        : []),
    ]);
  }

  private operationsTasks(): Promise<StaffTask>[] {
    return [
      this.task(
        'requests',
        LabScanRequest,
        { status: { $in: ['submitted', 'in_review'] } },
        'statusSince',
      ),
      this.task(
        'orders',
        MedicineOrder,
        { status: 'submitted' },
        'statusSince',
      ),
      this.task(
        'quotes',
        QuoteRequest,
        waitsForTeam(cairoDate(new Date())),
        'statusSince',
      ),
      this.task('questions', DoctorQuestion, {
        answerId: null,
        closedAt: null,
      }),
      this.task('enquiries', Enquiry, waitsForCall(cairoDate(new Date()))),
      this.task('interests', ServiceInterest, withStatus('new')),
      // The place has to answer these, and the team calls when it does not.
      this.task('visits', Booking, placeTurn, 'askedAt'),
      this.task('appointments', Appointment, placeTurn, 'askedAt'),
      this.weakReviews(),
      this.oldPrices(),
    ];
  }

  /** Open branches whose prices went off the patients' screens. */
  private async oldPrices(): Promise<StaffTask> {
    const branches = await this.model(Branch).find({ verified: true }, '_id');
    const old = await this.model(BranchPrice).distinct('branchId', {
      branchId: { $in: branches.map(({ _id }) => _id) },
      validTo: null,
      checkedAt: { $lt: freshSince() },
    });
    return { key: 'prices', count: old.length, since: null };
  }

  /** Unhappy patients that nobody has settled it with yet. */
  private async weakReviews(): Promise<StaffTask> {
    const found = await Promise.all([
      this.task('reviews', Booking, weakReview, 'review.at'),
      this.task('reviews', Appointment, weakReview, 'review.at'),
    ]);
    return {
      key: 'reviews',
      count: found.reduce((sum, { count }) => sum + count, 0),
      since: found.flatMap(({ since }) => since ?? []).sort()[0] ?? null,
    };
  }

  private async task<T>(
    key: TaskKey,
    entity: new () => T,
    waiting: QueryFilter<T>,
    sinceField: string | null = 'createdAt',
  ): Promise<StaffTask> {
    const model = this.model(entity);
    const count = await model.countDocuments(waiting);
    if (sinceField === null) return { key, count, since: null };
    const oldest = await model
      .findOne(waiting)
      .sort({ [sinceField]: 1 })
      .select(sinceField)
      .exec();
    const since = oldest?.get(sinceField) as Date | undefined;
    return { key, count, since: since?.toISOString() ?? null };
  }

  private model<T>(entity: new () => T): Model<T> {
    return this.connection.model<T>(entity.name);
  }
}
