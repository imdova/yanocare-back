import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, Types } from 'mongoose';
import { itemKey } from '../lab-scan-requests/item-key.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { Visit } from '../visits/visit.schema.js';
import { activeStatuses } from './booking-status.js';
import { Booking, type BookingDocument } from './booking.schema.js';

@Injectable()
export class BookingsRepository {
  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
  ) {}

  findByCode(
    code: string,
    userId?: Types.ObjectId,
  ): Promise<BookingDocument | null> {
    return this.bookings.findOne(userId ? { code, userId } : { code }).exec();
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

  /** Items some place already agreed to do, or is being asked to do. */
  async activeItemKeys(
    requestId: Types.ObjectId,
    session: ClientSession,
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

  /** Codes carry on from earlier bookings: -A, -B, then -C after a decline. */
  async createForVisits(
    request: LabScanRequestDocument,
    quoteId: Types.ObjectId,
    visits: Visit[],
    session: ClientSession,
  ): Promise<void> {
    const earlier = await this.bookings
      .countDocuments({ requestId: request._id })
      .session(session);
    const number = request.reference.replace('YC-', '');
    await this.bookings.insertMany(
      visits.map((visit, index) => ({
        code: `${number}-${String.fromCharCode(65 + earlier + index)}`,
        requestId: request._id,
        userId: request.userId,
        quoteId,
        visit,
        status: 'awaiting',
      })),
      { session },
    );
  }
}
