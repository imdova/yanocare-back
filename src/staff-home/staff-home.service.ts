import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Model, QueryFilter } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import type { StaffRole } from '../auth/staff-accounts.service.js';
import { Booking } from '../bookings/booking.schema.js';
import { Doctor } from '../doctors/doctor.schema.js';
import { DoctorQuestion } from '../doctor-questions/doctor-question.schema.js';
import { Enquiry } from '../enquiries/enquiry.schema.js';
import { Dispute } from '../finance/dispute.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { MedicineOrder } from '../medicine-orders/medicine-order.schema.js';
import { Branch } from '../providers/branch.schema.js';
import { ServiceInterest } from '../service-interests/service-interest.schema.js';
import { addDays, cairoDate, cairoInstant } from '../shared/cairo-date.js';
import { QuoteRequest } from '../written-quotes/quote-request.schema.js';

export const taskKeys = [
  'requests',
  'orders',
  'quotes',
  'questions',
  'enquiries',
  'visits',
  'appointments',
  'disputes',
  'branches',
  'doctors',
] as const;
export type TaskKey = (typeof taskKeys)[number];

export interface StaffTask {
  key: TaskKey;
  count: number;
  /** How long the oldest one has waited. Null when nothing waits. */
  since: string | null;
}

export interface StaffHomeResponse {
  tasks: StaffTask[];
  /** Null for roles that do not work with patients. */
  today: {
    newRequests: number;
    visits: number;
    interests: number;
  } | null;
}

const operations: StaffRole[] = ['operations', 'admin'];
const finance: StaffRole[] = ['finance', 'admin'];

/** What waits for each role, so nobody has to open every page to find out. */
@Injectable()
export class StaffHomeService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async get(role: StaffRole, now = new Date()): Promise<StaffHomeResponse> {
    const isOperations = operations.includes(role);
    const tasks = await Promise.all([
      ...(isOperations ? this.operationsTasks() : []),
      ...(finance.includes(role)
        ? [this.task('disputes', Dispute, { resolvedAt: null }, 'openedAt')]
        : []),
      ...(role === 'admin'
        ? [
            this.task('branches', Branch, { verified: false }),
            this.task('doctors', Doctor, { verified: false }),
          ]
        : []),
    ]);
    return { tasks, today: isOperations ? await this.today(now) : null };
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
      this.task('quotes', QuoteRequest, { status: 'submitted' }, 'statusSince'),
      this.task('questions', DoctorQuestion, { answerId: { $exists: false } }),
      this.task('enquiries', Enquiry, { answeredAt: null }),
      // The place has to answer these, and the team calls when it does not.
      this.task('visits', Booking, { status: 'awaiting' }),
      this.task('appointments', Appointment, { status: 'awaiting' }),
    ];
  }

  private async task<T>(
    key: TaskKey,
    entity: new () => T,
    waiting: QueryFilter<T>,
    sinceField = 'createdAt',
  ): Promise<StaffTask> {
    const model = this.model(entity);
    const [count, oldest] = await Promise.all([
      model.countDocuments(waiting),
      model
        .findOne(waiting)
        .sort({ [sinceField]: 1 })
        .select(sinceField)
        .lean<Record<string, Date | undefined>>(),
    ]);
    return { key, count, since: oldest?.[sinceField]?.toISOString() ?? null };
  }

  /** The calendar day in Cairo. Interests cover the last seven days. */
  private async today(now: Date): Promise<StaffHomeResponse['today']> {
    const date = cairoDate(now);
    const from = cairoInstant(date, '00:00');
    const to = cairoInstant(addDays(date, 1), '00:00');
    const sent = { createdAt: { $gte: from, $lt: to } };
    const slot = { $gte: from, $lt: to };
    const [requests, orders, quotes, bookedToday, visits, seen, interests] =
      await Promise.all([
        this.model(LabScanRequest).countDocuments(sent),
        this.model(MedicineOrder).countDocuments(sent),
        this.model(QuoteRequest).countDocuments(sent),
        this.model(Appointment).countDocuments(sent),
        this.model(Booking).countDocuments({
          status: 'confirmed',
          'visit.slotAt': slot,
        }),
        this.model(Appointment).countDocuments({
          status: 'confirmed',
          slotAt: slot,
        }),
        this.model(ServiceInterest).countDocuments({
          createdAt: { $gte: cairoInstant(addDays(date, -6), '00:00') },
        }),
      ]);
    return {
      newRequests: requests + orders + quotes + bookedToday,
      visits: visits + seen,
      interests,
    };
  }

  private model<T>(entity: new () => T): Model<T> {
    return this.connection.model<T>(entity.name);
  }
}
