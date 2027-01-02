import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { SessionsService } from '../auth/sessions.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { ownReview } from '../reviews/own-review.js';
import { toBookingResponse } from '../bookings/booking.response.js';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { EnquiriesService } from '../enquiries/enquiries.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { toLabScanRequestResponse } from '../lab-scan-requests/lab-scan-request.response.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import { LabScanRequestsService } from '../lab-scan-requests/lab-scan-requests.service.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { ServiceInterestsRepository } from '../service-interests/service-interests.repository.js';

const closedStatuses: RequestStatus[] = ['completed', 'no_show', 'cancelled'];
const isOpen = ({ status }: LabScanRequestDocument) =>
  !closedStatuses.includes(status);

export interface PersonResponse {
  name: string;
  relation: 'self' | 'family';
}

/** What a patient may see, take away and delete. */
@Injectable()
export class AccountService {
  constructor(
    private readonly records: PatientRecords,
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

  async people(user: UserDocument): Promise<PersonResponse[]> {
    return (await this.records.people(user._id)).map(({ name, relation }) => ({
      name,
      relation,
    }));
  }

  /** Everything we hold, in a file a person or a program can read. */
  async export(user: UserDocument): Promise<object> {
    const [people, requests, bookings, consents, messages] = await Promise.all([
      this.people(user),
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
      people,
      messages,
      requests: requests.map((request) => ({
        ...toLabScanRequestResponse(request),
        homeAddress: request.homeAddress ?? null,
      })),
      visits: bookings.map((booking) => ({
        ...toBookingResponse(booking),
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

  /** Cancels the request if it is open, and erases its prescription. */
  async withdrawConsent(user: UserDocument, reference: string): Promise<void> {
    const request = await this.requests.get(user._id, reference);
    if (isOpen(request)) {
      await this.bookings.cancelRequest(user._id, reference);
    }
    await this.records.erasePrescriptions([request._id]);
    await this.records.recordWithdrawal(request);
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
    await this.records.eraseIdentity(user._id);
    await this.enquiries.forget(mobile);
    await this.interests.forget(mobile);
    await this.users.forget(user._id);
    await this.sessions.endAll(user._id);
    await this.audit.record(user._id, 'account_deleted', user._id.toString());
  }
}
