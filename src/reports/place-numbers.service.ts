import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Types } from 'mongoose';
import { Appointment } from '../appointments/appointment.schema.js';
import { Booking } from '../bookings/booking.schema.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { StatusEvent } from '../lab-scan-requests/status-event.schema.js';
import { Branch } from '../providers/branch.schema.js';
import { Provider, type ProviderType } from '../providers/provider.schema.js';
import { groupByRequest } from './group-by-request.js';
import type { Span } from './period.js';
import {
  answeredAfter,
  summarisePlace,
  type PlaceFact,
  type PlaceSummary,
} from './place-facts.js';

export interface PlaceNumbers extends PlaceSummary {
  id: string;
  name: LocalizedText;
  type: ProviderType;
}

type BranchFact = PlaceFact & { branchId: Types.ObjectId };

/** How each place answers and keeps the visits that patients asked it for. */
@Injectable()
export class PlaceNumbersService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async list({ from, until }: Span): Promise<PlaceNumbers[]> {
    const asked = { createdAt: { $gte: from, $lt: until } };
    const facts = (
      await Promise.all([this.bookings(asked), this.appointments(asked)])
    ).flat();
    const branches = await this.connection
      .model<Branch>(Branch.name)
      .find({ _id: { $in: facts.map(({ branchId }) => branchId) } })
      .lean();
    const providerOf = new Map(
      branches.map(({ _id, providerId }) => [
        _id.toString(),
        providerId.toString(),
      ]),
    );
    const providers = await this.connection
      .model<Provider>(Provider.name)
      .find({ _id: { $in: branches.map(({ providerId }) => providerId) } })
      .lean();
    return providers.map(({ _id, type, nameAr, nameEn }) => ({
      id: _id.toString(),
      type,
      name: { ar: nameAr, en: nameEn },
      ...summarisePlace(
        facts.filter(
          ({ branchId }) =>
            providerOf.get(branchId.toString()) === _id.toString(),
        ),
      ),
    }));
  }

  private async bookings(asked: object): Promise<BranchFact[]> {
    const bookings = await this.connection
      .model<Booking>(Booking.name)
      .find(asked)
      .lean();
    const events = groupByRequest(
      await this.connection
        .model<StatusEvent>(StatusEvent.name)
        .find({
          requestId: { $in: bookings.map(({ requestId }) => requestId) },
        })
        .lean(),
    );
    return bookings.map((booking) => ({
      branchId: booking.visit.branchId,
      status: booking.status,
      priceMatched: booking.feedback?.priceMatched,
      answeredAfter: answeredAfter(
        booking.createdAt,
        booking.userId,
        // The history is of the whole request. Steps of one visit name it.
        (events.get(booking.requestId.toString()) ?? []).filter(({ reason }) =>
          reason?.startsWith(booking.code),
        ),
      ),
    }));
  }

  private async appointments(asked: object): Promise<BranchFact[]> {
    const appointments = await this.connection
      .model<Appointment>(Appointment.name)
      .find(asked)
      .lean();
    return appointments.map((appointment) => ({
      branchId: appointment.branchId,
      status: appointment.status,
      priceMatched: appointment.feedback?.priceMatched,
      answeredAfter: answeredAfter(
        appointment.createdAt,
        appointment.userId,
        appointment.events,
      ),
    }));
  }
}
