import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { Booking } from '../bookings/booking.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { StatusEvent } from '../lab-scan-requests/status-event.schema.js';
import { Quote } from '../offers/quote.schema.js';
import { summarise, type RequestFacts, type Summary } from './summarise.js';

const day = 24 * 60 * 60 * 1000;

export interface Report {
  total: Summary;
  areas: (Summary & { area: LocalizedText })[];
}

/** Reads what other areas saved. It changes nothing. */
@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(LabScanRequest.name)
    private readonly requests: Model<LabScanRequest>,
    @InjectModel(StatusEvent.name)
    private readonly events: Model<StatusEvent>,
    @InjectModel(Quote.name) private readonly quotes: Model<Quote>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    private readonly areas: AreasService,
  ) {}

  /** Requests sent in the last days, and how far each one went. */
  async lastDays(days: number): Promise<Report> {
    const facts = await this.factsSince(new Date(Date.now() - days * day));
    const names = await this.areas.namesById();
    return {
      total: summarise(facts),
      areas: [...names]
        .map(([id, area]) => ({
          area,
          ...summarise(facts.filter((fact) => fact.area === id)),
        }))
        .filter(({ requests }) => requests > 0)
        .sort((a, b) => b.requests - a.requests),
    };
  }

  private async factsSince(since: Date): Promise<RequestFacts[]> {
    const requests = await this.requests
      .find({ createdAt: { $gte: since } })
      .lean();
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
      const reached = (status: string) =>
        eventsOf.get(id)?.find(({ to }) => to === status);
      return {
        area: request.areaId.toString(),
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

function groupByRequest<T extends { requestId: { toString(): string } }>(
  rows: T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = row.requestId.toString();
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return groups;
}
