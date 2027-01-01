import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  Types,
  type ClientSession,
  type Connection,
  type Model,
} from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { ProvidersService } from '../providers/providers.service.js';
import { visitTotal } from '../visits/visit-total.js';
import type { Visit } from '../visits/visit.schema.js';
import {
  CommissionLine,
  commissionOn,
  type CommissionLineDocument,
} from './commission-line.schema.js';
import { Contract } from './contract.schema.js';
import { Dispute, type DisputeDocument } from './dispute.schema.js';
import type { ResolveDispute } from './finance.schemas.js';
import { findDispute } from './find-dispute.js';

/** What this area needs to know about a booking. */
export interface SettledBooking {
  _id: Types.ObjectId;
  code: string;
  status: string;
  visit: Visit;
  /** When the patient accepted the offer. */
  createdAt: Date;
  feedback?: { visited: boolean; priceMatched?: boolean };
}

@Injectable()
export class CommissionsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(CommissionLine.name)
    private readonly lines: Model<CommissionLine>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(Dispute.name) private readonly disputes: Model<Dispute>,
    private readonly providers: ProvidersService,
  ) {}

  /**
   * Brings the money in line with a booking, in the booking's transaction. Only
   * a completed visit owes a commission, and a dispute pauses it.
   */
  async follow(booking: SettledBooking, session: ClientSession): Promise<void> {
    const dispute =
      (await this.disputes
        .findOne({ bookingId: booking._id })
        .session(session)) ?? (await this.openDispute(booking, session));
    if (booking.status === 'completed') {
      await this.addLine(booking, dispute, session);
    }
    if (dispute && !dispute.resolvedAt) {
      await this.lines.updateOne(
        { bookingId: booking._id },
        { status: 'paused' },
        { session },
      );
    }
  }

  private async openDispute(
    booking: SettledBooking,
    session: ClientSession,
  ): Promise<DisputeDocument | null> {
    const reason = findDispute(booking);
    if (!reason) return null;
    const [dispute] = await this.disputes.create(
      [
        {
          bookingId: booking._id,
          code: booking.code,
          branchId: booking.visit.branchId,
          reason,
          agreedAmount: visitTotal(booking.visit),
          openedAt: new Date(),
        },
      ],
      { session },
    );
    return dispute;
  }

  listDisputes(open: boolean): Promise<DisputeDocument[]> {
    return this.disputes
      .find({ resolvedAt: open ? null : { $ne: null } })
      .sort(open ? { openedAt: 1 } : { resolvedAt: -1 })
      .limit(200)
      .exec();
  }

  /** Ends with what the patient really paid, or with no commission at all. */
  async resolve(
    id: string,
    { paidAmount, note }: ResolveDispute,
    staffId: Types.ObjectId,
  ): Promise<void> {
    await this.connection.transaction(async (session) => {
      const dispute = await this.disputes.findOneAndUpdate(
        { _id: new Types.ObjectId(id), resolvedAt: null },
        { resolvedAt: new Date(), resolvedBy: staffId, note },
        { session },
      );
      if (!dispute) throw new ApiException('request_changed');
      const line = await this.lines
        .findOne({ bookingId: dispute.bookingId })
        .session(session);
      if (paidAmount === null) {
        line?.set({ status: 'cancelled' });
      } else if (line) {
        line.set({
          status: 'due',
          baseAmount: paidAmount,
          amount:
            line.rate === null ? null : commissionOn(paidAmount, line.rate),
        });
      } else {
        await this.insertLine(
          {
            bookingId: dispute.bookingId,
            code: dispute.code,
            branchId: dispute.branchId,
            baseAmount: paidAmount,
          },
          dispute.openedAt,
          session,
        );
      }
      await line?.save({ session });
    });
  }

  /** Visits completed from `from` up to, but not including, `to`. */
  listLines(from: Date, to: Date): Promise<CommissionLineDocument[]> {
    return this.lines
      .find({ completedAt: { $gte: from, $lt: to } })
      .sort({ completedAt: 1 })
      .exec();
  }

  async ratesToday(): Promise<Map<string, number>> {
    const contracts = await this.contracts.find({ validTo: null });
    return new Map(
      contracts.map(({ providerId, rate }) => [providerId.toString(), rate]),
    );
  }

  /** From now on. Visits that had no contract yet take this first rate. */
  async setRate(
    providerId: Types.ObjectId,
    rate: number,
    staffId: Types.ObjectId,
  ): Promise<void> {
    await this.connection.transaction(async (session) => {
      const now = new Date();
      await this.contracts.updateOne(
        { providerId, validTo: null },
        { validTo: now },
        { session },
      );
      await this.contracts.create(
        [{ providerId, rate, validFrom: now, savedBy: staffId }],
        { session },
      );
      const waiting = await this.lines
        .find({ providerId, rate: null })
        .session(session);
      for (const line of waiting) {
        line.set({ rate, amount: commissionOn(line.baseAmount, rate) });
        await line.save({ session });
      }
    });
  }

  private async addLine(
    booking: SettledBooking,
    dispute: DisputeDocument | null,
    session: ClientSession,
  ): Promise<void> {
    // The dispute already said what this visit owes.
    if (dispute?.resolvedAt) return;
    const known = await this.lines
      .exists({ bookingId: booking._id })
      .session(session);
    if (known) return;
    await this.insertLine(
      {
        bookingId: booking._id,
        code: booking.code,
        branchId: booking.visit.branchId,
        baseAmount: visitTotal(booking.visit),
      },
      booking.createdAt,
      session,
    );
  }

  private async insertLine(
    line: Pick<
      CommissionLine,
      'bookingId' | 'code' | 'branchId' | 'baseAmount'
    >,
    acceptedAt: Date,
    session: ClientSession,
  ): Promise<void> {
    const [place] = await this.providers.listBranches({ _id: line.branchId });
    if (!place) throw new ApiException('branch_not_found');
    const providerId = place.provider._id;
    const contract =
      (await this.contracts
        .findOne({
          providerId,
          validFrom: { $lte: acceptedAt },
          $or: [{ validTo: null }, { validTo: { $gt: acceptedAt } }],
        })
        .session(session)) ??
      // Accepted before any contract: the first one counts.
      (await this.contracts
        .findOne({ providerId })
        .sort({ validFrom: 1 })
        .session(session));
    const rate = contract?.rate ?? null;
    await this.lines.create(
      [
        {
          ...line,
          providerId,
          rate,
          amount: rate === null ? null : commissionOn(line.baseAmount, rate),
          status: 'due',
          completedAt: new Date(),
        },
      ],
      { session },
    );
  }
}
