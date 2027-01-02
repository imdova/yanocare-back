import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { SessionsService } from '../auth/sessions.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { ownReview } from '../reviews/own-review.js';
import { toBookingResponse } from '../bookings/booking.response.js';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { EnquiriesService } from '../enquiries/enquiries.service.js';
import { toSafetyResponse } from '../safety-questions/safety.response.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { toLabScanRequestResponse } from '../lab-scan-requests/lab-scan-request.response.js';
import { LabScanRequestsService } from '../lab-scan-requests/lab-scan-requests.service.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { ServiceInterestsRepository } from '../service-interests/service-interests.repository.js';
import { isOpen, SentService } from './sent.service.js';

const lateArrival = 2 * 60 * 60 * 1000;

/** What the lists of each service do not say themselves. */
export interface AccountSummary {
  /** Who each thing is for, by its number. */
  names: Record<string, string>;
  /** Requests where a place offered another time. */
  newTimes: string[];
  /** Confirmed visits to labs and scan centres that are still ahead. */
  visits: {
    reference: string;
    slotAt: string;
    place: LocalizedText;
    branch: LocalizedText;
    isHome: boolean;
  }[];
}

/** What a patient may see, take away and delete. */
@Injectable()
export class AccountService {
  constructor(
    private readonly records: PatientRecords,
    private readonly sent: SentService,
    private readonly requests: LabScanRequestsService,
    private readonly bookings: BookingsService,
    private readonly bookingRecords: BookingsRepository,
    private readonly enquiries: EnquiriesService,
    private readonly interests: ServiceInterestsRepository,
    private readonly personalData: PersonalData,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  async summary(userId: Types.ObjectId): Promise<AccountSummary> {
    const [sent, people, bookings, requests] = await Promise.all([
      this.sent.list(userId),
      this.records.everyone(userId),
      this.bookingRecords.listForUser(userId),
      this.records.allRequests(userId),
    ]);
    const nameOf = new Map(people.map(({ _id, name }) => [String(_id), name]));
    const referenceOf = new Map(
      requests.map(({ _id, reference }) => [_id.toString(), reference]),
    );
    const newTimes = await this.bookingRecords.withNewTime(
      requests.map(({ _id }) => _id),
    );
    // Someone who is on the way or late still needs the address.
    const since = Date.now() - lateArrival;
    return {
      names: Object.fromEntries(
        sent.flatMap(({ reference, patientId }) => {
          const name = nameOf.get(patientId ?? '');
          return reference && name ? [[reference, name]] : [];
        }),
      ),
      newTimes: [...newTimes].flatMap((id) => referenceOf.get(id) ?? []),
      visits: bookings
        .filter(
          ({ status, visit }) =>
            status === 'confirmed' && visit.slotAt.getTime() > since,
        )
        .map(({ requestId, visit }) => ({
          reference: referenceOf.get(requestId.toString()) ?? '',
          slotAt: visit.slotAt.toISOString(),
          place: { ar: visit.providerAr, en: visit.providerEn },
          branch: { ar: visit.branchAr, en: visit.branchEn },
          isHome: visit.homeCollectionFee !== undefined,
        })),
    };
  }

  /** Everything we hold, in a file a person or a program can read. */
  async export(user: UserDocument): Promise<object> {
    const [people, requests, bookings, consents, messages] = await Promise.all([
      this.records.everyone(user._id),
      this.records.allRequests(user._id),
      this.bookingRecords.listForUser(user._id),
      this.records.allConsents(user._id),
      user.mobile ? this.enquiries.export(user.mobile) : [],
    ]);
    const references = new Map(
      requests.map((request) => [request._id.toString(), request.reference]),
    );
    return {
      ...(await this.personalData.export(user._id)),
      mobile: user.mobile,
      people: people.map(({ name, relation }) => ({ name, relation })),
      messages,
      requests: requests.map((request) => ({
        ...toLabScanRequestResponse(request),
        homeAddress: request.homeAddress ?? null,
      })),
      visits: bookings.map((booking) => ({
        ...toBookingResponse(booking),
        safetyAnswers: toSafetyResponse(booking.safety)?.answers ?? [],
        feedback: booking.feedback ?? null,
        review: ownReview(booking.review),
      })),
      consents: consents.map((consent) => ({
        request: references.get(consent.requestId.toString()),
        purpose: consent.purpose,
        text: consent.textVersion,
        withdrawn: consent.withdrawn,
        at: consent.givenAt,
      })),
    };
  }

  /** From the page of the request itself. */
  async withdrawConsent(user: UserDocument, reference: string): Promise<void> {
    const request = await this.requests.get(user._id, reference);
    await this.sent.withdraw(user._id, request._id.toString());
  }

  /** Cannot be undone. Money totals stay, without a name or a number. */
  async erase(user: UserDocument): Promise<void> {
    const { mobile } = user;
    if (!mobile) throw new ApiException('sign_in_required');
    for (const request of await this.records.allRequests(user._id)) {
      if (isOpen(request)) {
        await this.bookings.cancelRequest(user._id, request.reference);
      }
    }
    await this.personalData.erase(user._id);
    await this.bookingRecords.eraseSafety({ userId: user._id });
    await this.records.eraseIdentity(user._id);
    await this.enquiries.forget(mobile);
    await this.interests.forget(mobile);
    await this.users.forget(user._id);
    await this.sessions.endAll(user._id);
    await this.audit.record(user._id, 'account_deleted', user._id.toString());
  }
}
