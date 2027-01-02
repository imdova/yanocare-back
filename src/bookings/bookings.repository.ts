import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, Types } from 'mongoose';
import { itemKey } from '../lab-scan-requests/item-key.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import { activeStatuses, type BookingStatus } from './booking-status.js';
import { Booking, type BookingDocument } from './booking.schema.js';

export interface BookingFilter {
  code: string;
  /** Only this patient's. */
  userId?: Types.ObjectId;
  /** Only these branches'. */
  branchIds?: Types.ObjectId[];
}

/** One bad visit should not decide how a place looks. */
const minReviews = 5;

export interface PlaceRating {
  average: number;
  count: number;
}

@Injectable()
export class BookingsRepository {
  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
  ) {}

  /** Someone else's booking, or another branch's, is simply not found. */
  find({
    code,
    userId,
    branchIds,
  }: BookingFilter): Promise<BookingDocument | null> {
    return this.bookings
      .findOne({
        code,
        ...(userId ? { userId } : {}),
        ...(branchIds ? { 'visit.branchId': { $in: branchIds } } : {}),
      })
      .exec();
  }

  /** By branch id. */
  async ratings(): Promise<Map<string, PlaceRating>> {
    const rows = await this.bookings.aggregate<
      PlaceRating & { _id: Types.ObjectId }
    >([
      { $match: { review: { $exists: true } } },
      {
        $group: {
          _id: '$visit.branchId',
          average: { $avg: '$review.rating' },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gte: minReviews } } },
    ]);
    return new Map(
      rows.map(({ _id, average, count }) => [
        _id.toString(),
        { average: Math.round(average * 10) / 10, count },
      ]),
    );
  }

  listForUser(userId: Types.ObjectId): Promise<BookingDocument[]> {
    return this.bookings.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  listForBranches(
    branchIds: Types.ObjectId[],
    statuses: BookingStatus[],
    sort: 'askedAt' | 'visit.slotAt' | '-visit.slotAt',
  ): Promise<BookingDocument[]> {
    return this.bookings
      .find({ 'visit.branchId': { $in: branchIds }, status: { $in: statuses } })
      .sort(sort)
      .limit(100)
      .exec();
  }

  async countForBranches(
    branchIds: Types.ObjectId[],
  ): Promise<Map<BookingStatus, number>> {
    const rows = await this.bookings.aggregate<{
      _id: BookingStatus;
      count: number;
    }>([
      { $match: { 'visit.branchId': { $in: branchIds } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map(({ _id, count }) => [_id, count]));
  }

  listForRequest(
    requestId: Types.ObjectId,
    session: ClientSession | null = null,
  ): Promise<BookingDocument[]> {
    return this.bookings
      .find({ requestId })
      .sort({ code: 1 })
      .session(session)
      .exec();
  }

  /**
   * Requests where every place that has not answered offered another time, so
   * the patient is the one to call.
   */
  async withNewTime(requestIds: Types.ObjectId[]): Promise<Set<string>> {
    const waiting = await this.bookings
      .find({ requestId: { $in: requestIds }, status: 'awaiting' })
      .select('requestId proposedSlotAt')
      .lean();
    const withPlace = new Set(
      waiting
        .filter(({ proposedSlotAt }) => !proposedSlotAt)
        .map(({ requestId }) => requestId.toString()),
    );
    return new Set(
      waiting
        .map(({ requestId }) => requestId.toString())
        .filter((id) => !withPlace.has(id)),
    );
  }

  /** Items some place already agreed to do, or is being asked to do. */
  async activeItemKeys(
    requestId: Types.ObjectId,
    session: ClientSession | null,
  ): Promise<Set<string>> {
    const bookings = await this.listForRequest(requestId, session);
    return new Set(
      bookings
        .filter(({ status }) => activeStatuses.includes(status))
        .flatMap(({ visit }) => visit.lines)
        .filter(({ price }) => price !== undefined)
        .map(itemKey),
    );
  }

  /** What the patient told the places about their health. */
  async eraseSafety(
    filter: { userId: Types.ObjectId } | { requestId: Types.ObjectId },
  ): Promise<void> {
    await this.bookings.updateMany(filter, { $unset: { safety: 1 } });
  }

  /** Codes carry on from earlier bookings: -A, -B, then -C after a decline. */
  async createForVisits(
    request: LabScanRequestDocument,
    quoteId: Types.ObjectId,
    visits: Pick<Booking, 'visit' | 'safety'>[],
    session: ClientSession,
  ): Promise<void> {
    const earlier = await this.bookings
      .countDocuments({ requestId: request._id })
      .session(session);
    const number = request.reference.replace('YC-', '');
    await this.bookings.insertMany(
      visits.map(({ visit, safety }, index) => ({
        code: `${number}-${String.fromCharCode(65 + earlier + index)}`,
        requestId: request._id,
        userId: request.userId,
        quoteId,
        visit,
        safety,
        status: 'awaiting',
        askedAt: new Date(),
      })),
      { session },
    );
  }
}
