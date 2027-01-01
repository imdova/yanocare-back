import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model, Types, UpdateQuery } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import {
  healthConsentVersions,
  termsVersion,
} from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { PrivateUploads } from '../lab-scan-requests/private-uploads.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { cairoDate } from '../shared/cairo-date.js';
import { freeReference } from '../shared/free-reference.js';
import {
  QuoteRequest,
  type QuoteRequestDocument,
  type QuoteStatus,
} from './quote-request.schema.js';
import type {
  CreateQuoteRequest,
  QuoteGroup,
  SendQuotes,
} from './written-quotes.schemas.js';

const groups: Record<QuoteGroup, QuoteStatus[]> = {
  open: ['submitted', 'quoted'],
  chosen: ['chosen'],
  done: ['closed', 'cancelled'],
};

@Injectable()
export class WrittenQuotesService implements OnModuleInit {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(QuoteRequest.name)
    private readonly requests: Model<QuoteRequest>,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly records: PatientRecords,
    private readonly uploads: PrivateUploads,
    private readonly notifier: PatientNotifier,
    private readonly audit: AuditService,
    private readonly personalData: PersonalData,
  ) {}

  onModuleInit(): void {
    this.personalData.add({
      name: 'quoteRequests',
      export: async (userId) =>
        (await this.listForPatient(userId)).map((request) => ({
          reference: request.reference,
          service: request.service,
          need: request.need,
          details: request.details ?? null,
          status: request.status,
          quotes: request.quotes,
          at: request.createdAt,
        })),
      erase: (userId) => this.erase(userId),
    });
  }

  listForPatient(userId: Types.ObjectId): Promise<QuoteRequestDocument[]> {
    return this.requests.find({ userId }).sort({ createdAt: -1 }).limit(50);
  }

  async get(filter: {
    reference: string;
    userId?: Types.ObjectId;
  }): Promise<QuoteRequestDocument> {
    const request = await this.requests.findOne(filter);
    if (!request) throw new ApiException('order_not_found');
    return request;
  }

  /** Sending the same form again returns the first request. */
  async submit(
    userId: Types.ObjectId,
    input: CreateQuoteRequest,
    reports: Buffer[],
  ): Promise<QuoteRequestDocument> {
    const { submissionId, patient, area: areaSlug } = input;
    const earlier = await this.requests.findOne({ userId, submissionId });
    if (earlier) return earlier;
    const area = await this.areas.requireBySlug(areaSlug);
    await this.services.requireBookable(input.service, areaSlug);

    return this.uploads.keepFor(reports, (files) =>
      this.connection.transaction(async (session) => {
        const person = await this.records.savePerson(userId, patient, session);
        const [saved] = await this.requests.create(
          [
            {
              userId,
              submissionId,
              patientId: person._id,
              service: input.service,
              need: input.need,
              details: input.details || undefined,
              care: input.care,
              areaId: area._id,
              when: input.when,
              locale: input.locale,
              files,
              reference: await freeReference(this.requests, 'YQ', session),
              status: 'submitted',
              statusSince: new Date(),
            },
          ],
          { session },
        );
        await this.records.recordConsents(
          { userId, patientId: person._id, requestId: saved._id },
          [
            {
              purpose: 'health_data',
              textVersion: healthConsentVersions[patient.relation],
            },
            { purpose: 'terms', textVersion: termsVersion },
          ],
          session,
        );
        return saved;
      }),
    );
  }

  /** Replaces what was sent before, until the patient chooses. */
  async sendQuotes(reference: string, { quotes }: SendQuotes): Promise<void> {
    const today = cairoDate(new Date());
    if (quotes.some(({ validUntil }) => validUntil && validUntil < today)) {
      throw new ApiException('validation_failed');
    }
    const { userId, locale } = await this.move(
      { reference },
      ['submitted', 'quoted'],
      'quoted',
      { quotes },
    );
    await this.notifier.tell(
      { userId, locale, path: `/account/quotes/${reference}` },
      'quotes_ready',
    );
  }

  /** The patient wants a call about one of them. Nothing is booked. */
  async choose(
    userId: Types.ObjectId,
    reference: string,
    quoteId: string,
  ): Promise<void> {
    const { quotes } = await this.get({ userId, reference });
    const quote = quotes.find(({ _id }) => _id.toString() === quoteId);
    const isOver =
      quote?.validUntil && quote.validUntil < cairoDate(new Date());
    if (!quote || isOver) throw new ApiException('request_changed');
    await this.move({ userId, reference }, ['quoted', 'chosen'], 'chosen', {
      chosenQuoteId: quote._id,
    });
  }

  async cancel(userId: Types.ObjectId, reference: string): Promise<void> {
    await this.move(
      { userId, reference },
      ['submitted', 'quoted', 'chosen', 'cancelled'],
      'cancelled',
    );
  }

  /** Someone called the patient. */
  async close(reference: string): Promise<void> {
    await this.move({ reference }, ['chosen', 'closed'], 'closed');
  }

  async listForStaff(group: QuoteGroup): Promise<{
    requests: QuoteRequestDocument[];
    counts: Record<QuoteGroup, number>;
  }> {
    const count = (name: QuoteGroup) =>
      this.requests.countDocuments({ status: { $in: groups[name] } });
    const [requests, open, chosen, done] = await Promise.all([
      this.requests
        .find({ status: { $in: groups[group] } })
        .sort({ statusSince: group === 'done' ? -1 : 1 })
        .limit(100),
      count('open'),
      count('chosen'),
      count('done'),
    ]);
    return { requests, counts: { open, chosen, done } };
  }

  /** The view is written down before the report opens. */
  async openFile(
    actorUserId: Types.ObjectId,
    reference: string,
    fileId: string,
  ): Promise<{ content: Buffer; type: string }> {
    const { files } = await this.get({ reference });
    const file = files.find(({ _id }) => _id.toString() === fileId);
    if (!file) throw new ApiException('order_not_found');
    await this.audit.record(actorUserId, 'quote_file_viewed', reference);
    return { content: await this.uploads.read(file), type: file.type };
  }

  /** One step, so two people can never move a request at the same time. */
  private async move(
    filter: { reference: string; userId?: Types.ObjectId },
    from: QuoteStatus[],
    to: QuoteStatus,
    changes: UpdateQuery<QuoteRequest> = {},
  ): Promise<QuoteRequestDocument> {
    const moved = await this.requests.findOneAndUpdate(
      { ...filter, status: { $in: from } },
      { $set: { ...changes, status: to, statusSince: new Date() } },
      { returnDocument: 'after', runValidators: true },
    );
    if (moved) return moved;
    await this.get(filter);
    throw new ApiException('request_changed');
  }

  private async erase(userId: Types.ObjectId): Promise<void> {
    for (const request of await this.requests.find({ userId })) {
      if (request.status !== 'closed') {
        await this.cancel(userId, request.reference);
      }
      await this.uploads.remove(request.files);
      await this.requests.updateOne(
        { _id: request._id },
        { $unset: { details: 1 }, $set: { files: [], need: '' } },
      );
    }
  }
}
