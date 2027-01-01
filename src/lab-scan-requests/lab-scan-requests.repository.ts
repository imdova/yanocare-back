import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type {
  ClientSession,
  Connection,
  Model,
  QueryFilter,
  Types,
} from 'mongoose';
import { Attachment, type AttachmentDocument } from './attachment.schema.js';
import type { Consent } from './consent.schema.js';
import { PatientRecords } from './patient-records.js';
import {
  LabScanRequest,
  type LabScanRequestDocument,
} from './lab-scan-request.schema.js';
import { Patient } from './patient.schema.js';
import type { RequestStatus } from './request-status.js';
import { StatusEvent } from './status-event.schema.js';

export type PatientContacts = Map<
  string,
  { name: string; userId: Types.ObjectId; homeAddress: string | null }
>;

export interface CampaignCount {
  /** Null for patients who came by themselves. */
  campaign: string | null;
  requests: number;
  booked: number;
  completed: number;
}

export interface NewLabScanRequest {
  userId: Types.ObjectId;
  patient: Pick<Patient, 'name' | 'relation'>;
  request: Omit<
    LabScanRequest,
    | 'reference'
    | 'userId'
    | 'patientId'
    | 'status'
    | 'statusSince'
    | 'createdAt'
    | 'clarifications'
    | 'revision'
    | 'ownerUserId'
    | 'dueAt'
  >;
  attachments: Omit<Attachment, 'requestId'>[];
  consents: Pick<Consent, 'purpose' | 'textVersion'>[];
}

@Injectable()
export class LabScanRequestsRepository {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(LabScanRequest.name)
    private readonly requests: Model<LabScanRequest>,
    @InjectModel(Patient.name) private readonly patients: Model<Patient>,
    private readonly records: PatientRecords,
    @InjectModel(Attachment.name)
    private readonly attachments: Model<Attachment>,
    @InjectModel(StatusEvent.name)
    private readonly statusEvents: Model<StatusEvent>,
  ) {}

  findBySubmission(
    userId: Types.ObjectId,
    submissionId: string,
  ): Promise<LabScanRequestDocument | null> {
    return this.requests.findOne({ userId, submissionId }).exec();
  }

  listForUser(userId: Types.ObjectId): Promise<LabScanRequestDocument[]> {
    return this.requests
      .find({ userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .exec();
  }

  /** Someone else's request is simply not found. */
  findForUser(
    userId: Types.ObjectId,
    reference: string,
  ): Promise<LabScanRequestDocument | null> {
    return this.requests.findOne({ userId, reference }).exec();
  }

  listByStatus(
    statuses: RequestStatus[],
    order: 1 | -1,
    owner: QueryFilter<LabScanRequest> = {},
  ): Promise<LabScanRequestDocument[]> {
    return this.requests
      .find({ status: { $in: statuses }, ...owner })
      .sort({ statusSince: order })
      .limit(200)
      .exec();
  }

  async countByStatus(): Promise<Map<RequestStatus, number>> {
    const rows = await this.requests.aggregate<{
      _id: RequestStatus;
      count: number;
    }>([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    return new Map(rows.map(({ _id, count }) => [_id, count]));
  }

  /** How many requests each advert brought, and how far they went. */
  countByCampaign(): Promise<CampaignCount[]> {
    const count = (statuses: RequestStatus[]) => ({
      $sum: { $cond: [{ $in: ['$status', statuses] }, 1, 0] },
    });
    return this.requests.aggregate<CampaignCount>([
      {
        $group: {
          _id: { $ifNull: ['$campaign', null] },
          requests: { $sum: 1 },
          booked: count(['confirmed', 'completed', 'no_show']),
          completed: count(['completed']),
        },
      },
      {
        $project: {
          _id: 0,
          campaign: '$_id',
          requests: 1,
          booked: 1,
          completed: 1,
        },
      },
      { $sort: { requests: -1 } },
      { $limit: 100 },
    ]);
  }

  findByReference(reference: string): Promise<LabScanRequestDocument | null> {
    return this.requests.findOne({ reference }).exec();
  }

  listStatusEvents(requestId: Types.ObjectId): Promise<StatusEvent[]> {
    return this.statusEvents.find({ requestId }).sort({ at: 1, _id: 1 }).lean();
  }

  listAttachments(requestId: Types.ObjectId): Promise<AttachmentDocument[]> {
    return this.attachments.find({ requestId }).sort({ _id: 1 }).exec();
  }

  findAttachment(id: string): Promise<AttachmentDocument | null> {
    return this.attachments.findById(id).exec();
  }

  /** Who each visit is for, and where, by request id. */
  async contacts(requestIds: Types.ObjectId[]): Promise<PatientContacts> {
    const requests = await this.requests.find({ _id: { $in: requestIds } });
    const patients = await this.patients.find({
      _id: { $in: requests.map((r) => r.patientId) },
    });
    const names = new Map(patients.map((p) => [p._id.toString(), p.name]));
    return new Map(
      requests.map((r) => [
        r._id.toString(),
        {
          name: names.get(r.patientId.toString()) ?? '',
          userId: r.userId,
          homeAddress: r.homeAddress ?? null,
        },
      ]),
    );
  }

  /** The request, its consents, photos and first status are saved together or not at all. */
  create(input: NewLabScanRequest): Promise<LabScanRequestDocument> {
    return this.connection.transaction((session) =>
      this.createIn(session, input),
    );
  }

  private async createIn(
    session: ClientSession,
    { userId, patient, request, attachments, consents }: NewLabScanRequest,
  ): Promise<LabScanRequestDocument> {
    const at = new Date();
    const savedPatient = await this.records.savePerson(
      userId,
      patient,
      session,
    );

    const [saved] = await this.requests.create(
      [
        {
          ...request,
          userId,
          patientId: savedPatient._id,
          reference: await this.freeReference(session),
          status: 'submitted',
          statusSince: at,
        },
      ],
      { session },
    );

    await this.records.recordConsents(
      { userId, patientId: savedPatient._id, requestId: saved._id },
      consents,
      session,
    );
    await this.attachments.insertMany(
      attachments.map((file) => ({ ...file, requestId: saved._id })),
      { session },
    );
    await this.statusEvents.create(
      [{ requestId: saved._id, to: 'submitted', actorUserId: userId, at }],
      { session },
    );
    return saved;
  }

  private async freeReference(session: ClientSession): Promise<string> {
    for (;;) {
      const reference = `YC-${randomInt(100_000, 1_000_000)}`;
      const taken = await this.requests.exists({ reference }).session(session);
      if (!taken) return reference;
    }
  }
}
