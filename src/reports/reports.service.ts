import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { Booking } from '../bookings/booking.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import { StatusEvent } from '../lab-scan-requests/status-event.schema.js';
import { Quote } from '../offers/quote.schema.js';
import { groupByRequest } from './group-by-request.js';
import { isIn, periodOf, type PeriodDays, type Span } from './period.js';
import {
  PlaceNumbersService,
  type PlaceNumbers,
} from './place-numbers.service.js';
import {
  ServiceNumbersService,
  type ServiceNumbers,
} from './service-numbers.service.js';
import { countStages, type Stages } from './stages.js';
import { summarise, type RequestFacts, type Summary } from './summarise.js';

export interface Report {
  total: Summary;
  /** The same number of days, right before. */
  previous: Summary;
  /** Where the requests of this time are now. */
  stages: Stages;
  bars: {
    first: string;
    last: string;
    requests: number;
    /** Requests whose visits were done in these days, whenever they came. */
    completed: number;
  }[];
  /** Since the first request ever. */
  pilot: { requests: number; completed: number };
  areas: (Summary & { area: LocalizedText })[];
  places: PlaceNumbers[];
  services: ServiceNumbers[];
}

type DatedFacts = RequestFacts & { status: RequestStatus };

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
    private readonly places: PlaceNumbersService,
    private readonly services: ServiceNumbersService,
  ) {}

  /** Requests sent in the last days, and how far each one went. */
  async lastDays(days: PeriodDays): Promise<Report> {
    const period = periodOf(days);
    const [facts, before, endings, pilot, names, places, services] =
      await Promise.all([
        this.factsIn(period),
        this.factsIn(period.previous),
        this.completedIn(period),
        this.pilot(),
        this.areas.allNamesById(),
        this.places.list(period),
        this.services.list(period),
      ]);
    return {
      total: summarise(facts),
      previous: summarise(before),
      stages: countStages(facts.map(({ status }) => status)),
      bars: period.bars.map(({ first, last, ...span }) => ({
        first,
        last,
        requests: facts.filter(({ sentAt }) => isIn(span, new Date(sentAt)))
          .length,
        completed: endings.filter((at) => isIn(span, at)).length,
      })),
      pilot,
      areas: [...names]
        .map(([id, area]) => ({
          area,
          ...summarise(facts.filter((fact) => fact.area === id)),
        }))
        .filter(({ requests }) => requests > 0)
        .sort((a, b) => b.requests - a.requests),
      places,
      services,
    };
  }

  /** For the home screen of the team. */
  async lastWeek(): Promise<Summary> {
    return summarise(await this.factsIn(periodOf(7)));
  }

  private async pilot(): Promise<Report['pilot']> {
    const [requests, completed] = await Promise.all([
      this.requests.estimatedDocumentCount(),
      this.requests.countDocuments({ status: 'completed' }),
    ]);
    return { requests, completed };
  }

  /** One moment for each request, even if a visit was added to it later. */
  private async completedIn({ from, until }: Span): Promise<Date[]> {
    const firsts = await this.events.aggregate<{ at: Date }>([
      { $match: { to: 'completed', at: { $lt: until } } },
      { $group: { _id: '$requestId', at: { $min: '$at' } } },
      { $match: { at: { $gte: from } } },
    ]);
    return firsts.map(({ at }) => at);
  }

  private async factsIn({ from, until }: Span): Promise<DatedFacts[]> {
    const requests = await this.requests
      .find({ createdAt: { $gte: from, $lt: until } })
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
      const reached = (status: RequestStatus) =>
        eventsOf.get(id)?.find(({ to }) => to === status);
      return {
        area: request.areaId.toString(),
        status: request.status,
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
