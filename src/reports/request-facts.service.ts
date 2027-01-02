import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter, Types } from 'mongoose';
import { Booking } from '../bookings/booking.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import { StatusEvent } from '../lab-scan-requests/status-event.schema.js';
import { Quote } from '../offers/quote.schema.js';
import { groupByRequest } from './group-by-request.js';
import type { RequestFacts } from './summarise.js';

export type DatedFacts = RequestFacts & {
  status: RequestStatus;
  campaign?: string;
  bookingIds: Types.ObjectId[];
};

/** How far requests went, from what other areas saved. It changes nothing. */
@Injectable()
export class RequestFactsService {
  constructor(
    @InjectModel(LabScanRequest.name)
    private readonly requests: Model<LabScanRequest>,
    @InjectModel(StatusEvent.name)
    private readonly events: Model<StatusEvent>,
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
  ) {}

  async find(filter: QueryFilter<LabScanRequest>): Promise<DatedFacts[]> {
    const requests = await this.requests.find(filter).lean();
    const about = { requestId: { $in: requests.map(({ _id }) => _id) } };
    const [events, quotes, bookings] = await Promise.all([
      this.events.find(about).sort({ at: 1 }).lean(),
      this.quotes.find(about).lean(),
      this.bookings.find(about).lean(),
    ]);
    const eventsOf = groupByRequest(events);
    const quotesOf = groupByRequest(quotes);
    const bookingsOf = groupByRequest(bookings);

    return requests.map((request) => {
      const id = request._id.toString();
      const reached = (status: RequestStatus) =>
        eventsOf.get(id)?.find(({ to }) => to === status);
      return {
        area: request.areaId.toString(),
        status: request.status,
        campaign: request.campaign,
        bookingIds: (bookingsOf.get(id) ?? []).map(({ _id }) => _id),
        sentAt: request.createdAt.getTime(),
        offeredAt: reached('quoted')?.at.getTime(),
        isCovered: (quotesOf.get(id) ?? []).some(({ offers }) =>
          offers.some(({ visits }) =>
            visits.every(({ lines }) =>
              lines.every(({ price }) => price !== undefined),
            ),
          ),
        ),
        isConfirmed: Boolean(reached('confirmed')),
        isCompleted: Boolean(reached('completed')),
        priceAnswers: (bookingsOf.get(id) ?? []).flatMap(({ feedback }) =>
          feedback?.priceMatched === undefined ? [] : [feedback.priceMatched],
        ),
      };
    });
  }
}
