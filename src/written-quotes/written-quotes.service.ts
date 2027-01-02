import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type {
  Connection,
  Model,
  QueryFilter,
  Types,
  UpdateQuery,
} from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import { healthConsentFor } from '../lab-scan-requests/health-consent.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { termsVersion } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { PrivateUploads } from '../lab-scan-requests/private-uploads.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { cairoDate } from '../shared/cairo-date.js';
import { freeReference } from '../shared/free-reference.js';
import {
  QuoteRequest,
  type QuoteEvent,
  type QuoteRequestDocument,
  type QuoteStatus,
} from './quote-request.schema.js';
import type {
  AskPlace,
  CancelQuote,
  CreateQuoteRequest,
  RecordCall,
  SendQuotes,
  SetAskedState,
} from './written-quotes.schemas.js';

const maxAsked = 20;

/** Places are asked while the patient still has nothing to call about. */
const stillCollecting = {
  status: { $in: ['submitted', 'quoted'] satisfies QuoteStatus[] },
};

type NewEvent = Omit<QuoteEvent, 'at'>;

/** With `userId` when the patient asks, so nobody reaches another's. */
interface RequestKey {
  reference: string;
  userId?: Types.ObjectId;
}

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
          notes: request.events.flatMap(({ text }) => text ?? []),
          at: request.createdAt,
        })),
      erase: (userId) => this.erase(userId),
      sent: {
        list: async (userId) =>
          (await this.requests.find({ userId })).map((request) => ({
            id: request._id.toString(),
            kind: 'quotes',
            reference: request.reference,
            patientId: request.patientId.toString(),
            isOpen: !['closed', 'cancelled'].includes(request.status),
          })),
        withdraw: async (userId, id) => {
          const request = await this.requests.findOne({ userId, _id: id });
          if (!request) throw new ApiException('order_not_found');
          await this.eraseOne(request);
        },
      },
    });
  }

  listForPatient(userId: Types.ObjectId): Promise<QuoteRequestDocument[]> {
    return this.requests.find({ userId }).sort({ createdAt: -1 }).limit(50);
  }

  async get(key: RequestKey): Promise<QuoteRequestDocument> {
    const request = await this.requests.findOne({ ...key });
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
              textVersion: healthConsentFor(patient),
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
  async sendQuotes(
    actorUserId: Types.ObjectId,
    reference: string,
    { quotes }: SendQuotes,
  ): Promise<void> {
    const today = cairoDate(new Date());
    if (quotes.some(({ validUntil }) => validUntil && validUntil < today)) {
      throw new ApiException('validation_failed');
    }
    const { userId, locale } = await this.move(
      { reference },
      ['submitted', 'quoted'],
      'quoted',
      { kind: 'quoted', actorUserId },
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
    await this.move(
      { userId, reference },
      ['quoted', 'chosen'],
      'chosen',
      { kind: 'chosen', actorUserId: userId, place: quote.place },
      { chosenQuoteId: quote._id },
    );
  }

  async cancel(userId: Types.ObjectId, reference: string): Promise<void> {
    const { status } = await this.get({ userId, reference });
    if (status === 'cancelled') return;
    await this.move(
      { userId, reference },
      ['submitted', 'quoted', 'chosen'],
      'cancelled',
      { kind: 'cancelled', actorUserId: userId },
    );
  }

  /** The patient asked us to, or no place can do it. */
  async cancelForPatient(
    actorUserId: Types.ObjectId,
    reference: string,
    details: CancelQuote,
  ): Promise<void> {
    const { userId, locale } = await this.move(
      { reference },
      ['submitted', 'quoted', 'chosen'],
      'cancelled',
      { kind: 'cancelled', actorUserId, ...details },
    );
    await this.notifier.tell(
      { userId, locale, path: `/account/quotes/${reference}` },
      'closed',
    );
  }

  /** What came out of the call the patient asked for. */
  async recordCall(
    actorUserId: Types.ObjectId,
    reference: string,
    details: RecordCall,
  ): Promise<void> {
    const event = { kind: 'called' as const, actorUserId, ...details };
    if (details.result === 'no_answer') {
      // The wait goes on, so its start does not move.
      await this.keep({ reference }, { status: 'chosen' }, event);
      return;
    }
    const wantsMore = details.result === 'other_quotes';
    await this.move(
      { reference },
      ['chosen'],
      wantsMore ? 'submitted' : 'closed',
      event,
      wantsMore ? { chosenQuoteId: null } : {},
    );
  }

  /** So that two colleagues never ask the same hospital. */
  async askPlace(
    actorUserId: Types.ObjectId,
    reference: string,
    { name }: AskPlace,
  ): Promise<void> {
    const { asked } = await this.get({ reference });
    if (asked.length >= maxAsked || asked.some((one) => one.name === name)) {
      throw new ApiException('request_changed');
    }
    await this.keep(
      { reference },
      { ...stillCollecting, 'asked.name': { $ne: name } },
      { kind: 'asked', actorUserId, place: name },
      { $push: { asked: { name, state: 'waiting', askedAt: new Date() } } },
    );
  }

  async setAskedState(
    actorUserId: Types.ObjectId,
    reference: string,
    placeId: string,
    { state }: SetAskedState,
  ): Promise<void> {
    const { asked } = await this.get({ reference });
    const place = asked.find(({ _id }) => _id.toString() === placeId);
    if (!place) throw new ApiException('request_changed');
    const condition = { ...stillCollecting, 'asked._id': place._id };
    const change = { $set: { 'asked.$.state': state } };
    if (state === 'declined' && place.state !== 'declined') {
      const event = { kind: 'declined' as const, place: place.name };
      await this.keep(
        { reference },
        condition,
        { ...event, actorUserId },
        change,
      );
      return;
    }
    await this.requests.updateOne({ reference, ...condition }, change);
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
  private move(
    request: RequestKey,
    from: QuoteStatus[],
    to: QuoteStatus,
    event: NewEvent,
    changes: UpdateQuery<QuoteRequest> = {},
  ): Promise<QuoteRequestDocument> {
    return this.keep(request, { status: { $in: from } }, event, {
      $set: { ...changes, status: to, statusSince: new Date() },
    });
  }

  /** Writes down what happened, with the change it made, if any. */
  private async keep(
    request: RequestKey,
    conditions: QueryFilter<QuoteRequest>,
    event: NewEvent,
    { $push, ...change }: UpdateQuery<QuoteRequest> = {},
  ): Promise<QuoteRequestDocument> {
    const changed = await this.requests.findOneAndUpdate(
      { ...request, ...conditions },
      { ...change, $push: { ...$push, events: { ...event, at: new Date() } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (changed) return changed;
    await this.get(request);
    throw new ApiException('request_changed');
  }

  private async erase(userId: Types.ObjectId): Promise<void> {
    for (const request of await this.requests.find({ userId })) {
      await this.eraseOne(request);
    }
  }

  private async eraseOne(request: QuoteRequestDocument): Promise<void> {
    if (request.status !== 'closed') {
      await this.cancel(request.userId, request.reference);
    }
    await this.uploads.remove(request.files);
    await this.requests.updateOne(
      { _id: request._id },
      {
        $unset: { details: 1, 'events.$[].text': 1 },
        $set: { files: [], need: '' },
      },
    );
  }
}
