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
import type { DeadlineKind } from '../team-rules/deadlines.js';
import {
  TeamRulesService,
  type Deadline,
} from '../team-rules/team-rules.service.js';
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
  /** When the first of them is late. Null for work without a limit. */
  dueAt: string | null;
}

/** When a part of the waiting work is late. */
interface Limit<T> {
  /** Leave it out for all of it. */
  where?: QueryFilter<T>;
  dueAt: (since: Date) => Date;
  /** The field with the start of the wait, when it is another one. */
  from?: string;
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
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly rules: TeamRulesService,
  ) {}

  async list(role: StaffRole): Promise<StaffTask[]> {
    const deadline = await this.rules.deadlines();
    return Promise.all([
      ...(operations.includes(role) ? this.operationsTasks(deadline) : []),
      ...(finance.includes(role)
        ? [
            this.task('disputes', Dispute, { resolvedAt: null }, 'openedAt', [
              { dueAt: (since) => deadline('complaint', since) },
            ]),
          ]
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

  private operationsTasks(deadline: Deadline): Promise<StaffTask>[] {
    const within = (kind: DeadlineKind) => (since: Date) =>
      deadline(kind, since);
    return [
      this.task(
        'requests',
        LabScanRequest,
        { status: { $in: ['submitted', 'in_review'] } },
        'statusSince',
        [{ dueAt: within('request') }],
      ),
      this.task(
        'orders',
        MedicineOrder,
        { status: 'submitted' },
        'statusSince',
        [{ dueAt: within('order') }],
      ),
      this.task(
        'quotes',
        QuoteRequest,
        waitsForTeam(cairoDate(new Date())),
        'statusSince',
        [
          { where: { status: 'submitted' }, dueAt: within('quote') },
          { where: { status: 'chosen' }, dueAt: within('quoteCall') },
        ],
      ),
      this.task(
        'questions',
        DoctorQuestion,
        { answerId: null, closedAt: null },
        'createdAt',
        [
          { where: { sentAt: null }, dueAt: within('question') },
          {
            where: { sentAt: { $ne: null } },
            dueAt: within('doctorAnswer'),
            from: 'sentAt',
          },
        ],
      ),
      this.task(
        'enquiries',
        Enquiry,
        waitsForCall(cairoDate(new Date())),
        'createdAt',
        // A call on a chosen day is on time for that whole day.
        [
          {
            where: { callOn: null, topic: 'complaint' },
            dueAt: within('complaint'),
          },
          {
            where: { callOn: null, topic: { $ne: 'complaint' } },
            dueAt: within('message'),
          },
        ],
      ),
      this.task('interests', ServiceInterest, withStatus('new')),
      // The place has to answer these, and the team calls when it does not.
      this.task('visits', Booking, placeTurn, 'askedAt', [
        { dueAt: within('place') },
      ]),
      this.task('appointments', Appointment, placeTurn, 'askedAt', [
        { dueAt: within('place') },
      ]),
      this.weakReviews(within('complaint')),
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
    return { key: 'prices', count: old.length, since: null, dueAt: null };
  }

  /** Unhappy patients that nobody has settled it with yet. */
  private async weakReviews(dueAt: (since: Date) => Date): Promise<StaffTask> {
    const limits = [{ dueAt }];
    const found = await Promise.all([
      this.task('reviews', Booking, weakReview, 'review.at', limits),
      this.task('reviews', Appointment, weakReview, 'review.at', limits),
    ]);
    return {
      key: 'reviews',
      count: found.reduce((sum, { count }) => sum + count, 0),
      since: found.flatMap(({ since }) => since ?? []).sort()[0] ?? null,
      dueAt: found.flatMap((task) => task.dueAt ?? []).sort()[0] ?? null,
    };
  }

  private async task<T>(
    key: TaskKey,
    entity: new () => T,
    waiting: QueryFilter<T>,
    sinceField: string | null = 'createdAt',
    limits: Limit<T>[] = [],
  ): Promise<StaffTask> {
    const model = this.model(entity);
    const count = await model.countDocuments(waiting);
    if (sinceField === null || count === 0) {
      return { key, count, since: null, dueAt: null };
    }
    const oldest = (where: QueryFilter<T>, field: string) =>
      this.oldest(model, where, field);
    const ends = await Promise.all(
      limits.map(async ({ where = {}, dueAt, from = sinceField }) => {
        const since = await oldest({ $and: [waiting, where] }, from);
        return since ? dueAt(since).toISOString() : [];
      }),
    );
    const since = await oldest(waiting, sinceField);
    return {
      key,
      count,
      since: since?.toISOString() ?? null,
      dueAt: ends.flat().sort()[0] ?? null,
    };
  }

  private async oldest<T>(
    model: Model<T>,
    where: QueryFilter<T>,
    field: string,
  ): Promise<Date | undefined> {
    const row = await model
      .findOne(where)
      .sort({ [field]: 1 })
      .select(field)
      .exec();
    return row?.get(field) as Date | undefined;
  }

  private model<T>(entity: new () => T): Model<T> {
    return this.connection.model<T>(entity.name);
  }
}
