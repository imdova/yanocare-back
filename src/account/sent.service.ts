import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { isGuardianConsent } from '../lab-scan-requests/health-consent.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import {
  PersonalData,
  type Sent,
  type SentKind,
  type SentSource,
} from '../personal-data/personal-data.js';

/** An expired offer can still be asked for again, so it counts as open. */
const finished: RequestStatus[] = ['completed', 'no_show', 'cancelled'];
export const isOpen = ({ status }: LabScanRequestDocument) =>
  !finished.includes(status);

export interface ConsentResponse {
  /** What was sent with it. */
  id: string;
  /** Empty once the thing itself was deleted. */
  kind: SentKind | null;
  reference: string | null;
  givenAt: string;
  /** Given for someone under 18. */
  asGuardian: boolean;
  withdrawnAt: string | null;
}

/** Everything one patient sent, of every kind, and the consent behind each. */
@Injectable()
export class SentService {
  constructor(
    private readonly records: PatientRecords,
    private readonly bookings: BookingsService,
    private readonly bookingRecords: BookingsRepository,
    private readonly personalData: PersonalData,
  ) {}

  async list(userId: Types.ObjectId): Promise<Sent[]> {
    const lists = await Promise.all(
      this.sources.map((source) => source.list(userId)),
    );
    return lists.flat();
  }

  /** One line for each thing that was sent, the latest first. */
  async consents(userId: Types.ObjectId): Promise<ConsentResponse[]> {
    const [rows, sent] = await Promise.all([
      this.records.allConsents(userId),
      this.list(userId),
    ]);
    const health = rows.filter(({ purpose }) => purpose === 'health_data');
    const about = new Map(sent.map((one) => [one.id, one]));
    const withdrawals = new Map(
      health
        .filter(({ withdrawn }) => withdrawn)
        .map(({ requestId, givenAt }) => [requestId.toString(), givenAt]),
    );
    return health
      .filter(({ withdrawn }) => !withdrawn)
      .map(({ requestId, givenAt, textVersion }) => {
        const id = requestId.toString();
        const thing = about.get(id);
        return {
          id,
          kind: thing?.kind ?? null,
          reference: thing?.reference ?? null,
          givenAt: givenAt.toISOString(),
          asGuardian: isGuardianConsent(textVersion),
          withdrawnAt: withdrawals.get(id)?.toISOString() ?? null,
        };
      });
  }

  /** Cancels it if it is open, and erases what was told and uploaded. */
  async withdraw(userId: Types.ObjectId, id: string): Promise<void> {
    const consent = (await this.records.allConsents(userId)).filter(
      ({ requestId, purpose }) =>
        purpose === 'health_data' && requestId.toString() === id,
    );
    if (consent.length === 0) throw new ApiException('consent_not_found');
    // Asking twice changes nothing.
    if (consent.some(({ withdrawn }) => withdrawn)) return;
    for (const source of this.sources) {
      const found = (await source.list(userId)).some((one) => one.id === id);
      if (found) await source.withdraw(userId, id);
    }
    const { patientId, requestId } = consent[0];
    await this.records.recordWithdrawal({ userId, patientId, requestId });
  }

  private get sources(): SentSource[] {
    return [this.labScans, ...this.personalData.sentSources];
  }

  private readonly labScans: SentSource = {
    list: async (userId) =>
      (await this.records.allRequests(userId)).map((request) => ({
        id: request._id.toString(),
        kind: 'tests',
        reference: request.reference,
        patientId: request.patientId.toString(),
        isOpen: isOpen(request),
      })),
    withdraw: async (userId, id) => {
      const request = (await this.records.allRequests(userId)).find(
        ({ _id }) => _id.toString() === id,
      );
      if (!request) throw new ApiException('request_not_found');
      if (isOpen(request)) {
        await this.bookings.cancelRequest(userId, request.reference);
      }
      await this.records.erasePrescriptions([request._id]);
      await this.bookingRecords.eraseSafety({ requestId: request._id });
    },
  };
}
