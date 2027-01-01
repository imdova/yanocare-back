import { Injectable } from '@nestjs/common';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { LabScanRequestsService } from '../lab-scan-requests/lab-scan-requests.service.js';
import { ProvidersService } from '../providers/providers.service.js';
import type { BookingStatus } from './booking-status.js';
import type { BookingDocument } from './booking.schema.js';
import { BookingsRepository } from './bookings.repository.js';
import type { PlaceTab } from './bookings.schemas.js';
import {
  toStaffBookingResponse,
  type StaffBookingResponse,
} from './staff-booking.response.js';

const tabs = {
  new: { statuses: ['awaiting'], sort: 'askedAt' },
  confirmed: { statuses: ['confirmed'], sort: 'visit.slotAt' },
  done: { statuses: ['completed', 'no_show'], sort: '-visit.slotAt' },
} as const satisfies Record<
  PlaceTab,
  { statuses: BookingStatus[]; sort: string }
>;

export interface PlaceBookingsResponse {
  branches: { provider: LocalizedText; branch: LocalizedText }[];
  counts: Record<PlaceTab, number>;
  bookings: StaffBookingResponse[];
}

/** What a lab or a scan centre sees: its own branches, and nothing else. */
@Injectable()
export class PlaceBookingsService {
  constructor(
    private readonly bookings: BookingsRepository,
    private readonly requests: LabScanRequestsService,
    private readonly providers: ProvidersService,
    private readonly users: UsersService,
  ) {}

  async list(
    { branchIds }: UserDocument,
    tab: PlaceTab,
  ): Promise<PlaceBookingsResponse> {
    const { statuses, sort } = tabs[tab];
    const [found, counts, branches] = await Promise.all([
      this.bookings.listForBranches(branchIds, [...statuses], sort),
      this.bookings.countForBranches(branchIds),
      this.providers.listBranches({ _id: { $in: branchIds } }),
    ]);
    const contacts = await this.requests.contacts(
      found.map((booking) => booking.requestId),
    );
    const mobiles = await this.users.mobilesOf(
      [...contacts.values()].map(({ userId }) => userId),
    );
    const patientOf = (booking: BookingDocument) => {
      const contact = contacts.get(booking.requestId.toString());
      return (
        contact && {
          ...contact,
          mobile: mobiles.get(contact.userId.toString()) ?? '',
        }
      );
    };
    const count = (name: PlaceTab) =>
      tabs[name].statuses.reduce((sum, s) => sum + (counts.get(s) ?? 0), 0);
    return {
      branches: branches.map(({ branch, provider }) => ({
        provider: { ar: provider.nameAr, en: provider.nameEn },
        branch: { ar: branch.nameAr, en: branch.nameEn },
      })),
      counts: {
        new: count('new'),
        confirmed: count('confirmed'),
        done: count('done'),
      },
      bookings: found.map((booking) =>
        toStaffBookingResponse(booking, patientOf(booking)),
      ),
    };
  }
}
