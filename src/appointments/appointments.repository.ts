import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type {
  ClientSession,
  Connection,
  Model,
  QueryFilter,
  Types,
} from 'mongoose';
import { CommissionsService } from '../finance/commissions.service.js';
import { isDuplicateKey } from '../infrastructure/database/is-duplicate-key.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { Appointment, type AppointmentDocument } from './appointment.schema.js';

export interface AppointmentFilter {
  code: string;
  /** Only this patient's. */
  userId?: Types.ObjectId;
  /** Only these branches'. */
  branchIds?: Types.ObjectId[];
}

export interface TakenSlots {
  /** The times already given at one practice. */
  at(practiceId: Types.ObjectId): Set<number>;
}

@Injectable()
export class AppointmentsRepository {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Appointment.name)
    private readonly appointments: Model<Appointment>,
    private readonly commissions: CommissionsService,
  ) {}

  list(
    filter: QueryFilter<Appointment>,
    sort: Record<string, 1 | -1>,
  ): Promise<AppointmentDocument[]> {
    return this.appointments.find(filter).sort(sort).limit(200).exec();
  }

  count(filter: QueryFilter<Appointment>): Promise<number> {
    return this.appointments.countDocuments(filter).exec();
  }

  findOne(
    filter: QueryFilter<Appointment>,
  ): Promise<AppointmentDocument | null> {
    return this.appointments.findOne(filter).exec();
  }

  async taken(practiceIds: Types.ObjectId[]): Promise<TakenSlots> {
    const rows = await this.appointments
      .find({
        practiceId: { $in: practiceIds },
        holdsSlot: true,
        slotAt: { $gte: new Date() },
      })
      .select({ practiceId: 1, slotAt: 1 })
      .lean();
    const byPractice = new Map<string, Set<number>>();
    for (const { practiceId, slotAt } of rows) {
      const id = practiceId.toString();
      byPractice.set(id, (byPractice.get(id) ?? new Set()).add(+slotAt));
    }
    return { at: (id) => byPractice.get(id.toString()) ?? new Set() };
  }

  /** `prepare` runs in the same transaction and returns what to save. */
  async create(
    prepare: (
      session: ClientSession,
    ) => Promise<Omit<Appointment, 'code' | 'createdAt' | 'revision'>>,
    afterSave: (
      saved: AppointmentDocument,
      session: ClientSession,
    ) => Promise<void>,
  ): Promise<AppointmentDocument> {
    return this.guardSlot(() =>
      this.connection.transaction(async (session) => {
        const values = await prepare(session);
        const [saved] = await this.appointments.create(
          [{ ...values, code: await this.freeCode(session) }],
          { session },
        );
        await afterSave(saved, session);
        return saved;
      }),
    );
  }

  /** Changes one appointment, and its commission with it. */
  async change(
    { code, userId, branchIds }: AppointmentFilter,
    work: (appointment: AppointmentDocument) => void,
  ): Promise<AppointmentDocument> {
    return this.guardSlot(() =>
      this.connection.transaction(async (session) => {
        const appointment = await this.appointments.findOneAndUpdate(
          {
            code,
            ...(userId && { userId }),
            ...(branchIds && { branchId: { $in: branchIds } }),
          },
          { $inc: { revision: 1 } },
          { session, returnDocument: 'after' },
        );
        if (!appointment) throw new ApiException('appointment_not_found');
        work(appointment);
        await appointment.save({ session });
        await this.commissions.follow(
          {
            _id: appointment._id,
            code,
            status: appointment.status,
            createdAt: appointment.createdAt,
            feedback: appointment.feedback,
            branchId: appointment.branchId,
            amount: appointment.fee,
          },
          session,
        );
        return appointment;
      }),
    );
  }

  async eraseWords(userId: Types.ObjectId): Promise<void> {
    await this.appointments.updateMany(
      { userId },
      { $unset: { homeAddress: 1, reason: 1 } },
    );
  }

  private async guardSlot<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isDuplicateKey(error)) throw new ApiException('slot_taken');
      throw error;
    }
  }

  private async freeCode(session: ClientSession): Promise<string> {
    for (;;) {
      const code = `${randomInt(100_000, 1_000_000)}-D`;
      const taken = await this.appointments.exists({ code }).session(session);
      if (!taken) return code;
    }
  }
}
