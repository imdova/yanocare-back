import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Types, type Connection, type QueryFilter } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { User } from '../auth/user.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { Patient } from '../lab-scan-requests/patient.schema.js';
import { MedicineOrder } from '../medicine-orders/medicine-order.schema.js';
import type { SearchText } from '../staff-home/staff-search.schemas.js';
import { QuoteRequest } from '../written-quotes/quote-request.schema.js';
import { DoctorQuestion } from '../doctor-questions/doctor-question.schema.js';

export interface FoundPatient {
  id: string;
  name: string | null;
  /** With the middle hidden, such as 0100•••0555. */
  mobile: string;
  itemCount: number;
  lastAt: string | null;
}

interface Owned {
  userId: Types.ObjectId;
  createdAt: Date;
}

/** Everything a patient can send, each with its own collection. */
const sources = [
  LabScanRequest,
  Appointment,
  MedicineOrder,
  QuoteRequest,
  DoctorQuestion,
];

/** Finds one patient by mobile or by the number of something they sent. */
@Injectable()
export class PatientFinder {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  /** There is no way to list patients, only to look for one. */
  async search(
    actorUserId: Types.ObjectId,
    { mobile, digits }: SearchText,
  ): Promise<FoundPatient[]> {
    const ids = digits ? await this.ownersOf(digits) : [];
    const users = await this.users(mobile ? { mobile } : { _id: { $in: ids } });
    const names = await this.namesOf(users.map(({ _id }) => _id));
    return Promise.all(
      users.map(async ({ _id, mobile: number = '' }) => {
        const id = _id.toString();
        await this.audit.record(actorUserId, 'patient_searched', id);
        return {
          id,
          name: names.get(id) ?? null,
          mobile: hideMiddle(number),
          ...(await this.activityOf(_id)),
        };
      }),
    );
  }

  /** An open account of a patient. Staff and erased accounts are not found. */
  async find(id: Types.ObjectId): Promise<(User & { createdAt: Date }) | null> {
    const [user] = await this.users({ _id: id });
    return user ?? null;
  }

  /** The name each person uses for themselves, or the first one they wrote. */
  async namesOf(userIds: Types.ObjectId[]): Promise<Map<string, string>> {
    const people = await this.connection
      .model<Patient>(Patient.name)
      .find({ ownerUserId: { $in: userIds }, name: { $not: /^—/ } })
      .sort({ relation: 1, _id: -1 })
      .lean();
    return new Map(
      people.map(({ ownerUserId, name }) => [ownerUserId.toString(), name]),
    );
  }

  private users(filter: QueryFilter<User>) {
    return this.connection
      .model<User>(User.name)
      .find({ ...filter, roles: 'patient', active: true })
      .limit(10)
      .lean<(User & { _id: Types.ObjectId; createdAt: Date })[]>();
  }

  private async ownersOf(digits: string): Promise<Types.ObjectId[]> {
    const references = ['YC', 'YM', 'YQ'].map((kind) => `${kind}-${digits}`);
    const rows = await Promise.all([
      ...[LabScanRequest, MedicineOrder, QuoteRequest].map(({ name }) =>
        this.connection
          .model<Owned>(name)
          .find({ reference: { $in: references } })
          .select('userId')
          .lean(),
      ),
      this.connection
        .model<Owned>(Appointment.name)
        .find({ code: new RegExp(`^${digits}-`) })
        .select('userId')
        .lean(),
    ]);
    return rows.flat().map(({ userId }) => userId);
  }

  private async activityOf(
    userId: Types.ObjectId,
  ): Promise<Pick<FoundPatient, 'itemCount' | 'lastAt'>> {
    const found = await Promise.all(
      sources.map(async ({ name }) => {
        const model = this.connection.model<Owned>(name);
        const [count, last] = await Promise.all([
          model.countDocuments({ userId }),
          model.findOne({ userId }).sort({ createdAt: -1 }).lean(),
        ]);
        return { count, last: last?.createdAt.toISOString() };
      }),
    );
    return {
      itemCount: found.reduce((sum, { count }) => sum + count, 0),
      lastAt:
        found
          .flatMap(({ last }) => last ?? [])
          .sort()
          .at(-1) ?? null,
    };
  }
}

/** Enough to recognise a number that was just said on the phone. */
export function hideMiddle(mobile: string): string {
  const local = mobile.replace('+2', '');
  return `${local.slice(0, 4)}•••${local.slice(-4)}`;
}
