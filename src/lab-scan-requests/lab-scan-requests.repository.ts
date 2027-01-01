import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model, Types } from 'mongoose';
import { Attachment } from './attachment.schema.js';
import { Consent } from './consent.schema.js';
import {
  LabScanRequest,
  type LabScanRequestDocument,
} from './lab-scan-request.schema.js';
import { Patient } from './patient.schema.js';
import { StatusEvent } from './status-event.schema.js';

export interface NewLabScanRequest {
  userId: Types.ObjectId;
  patient: Pick<Patient, 'name' | 'relation'>;
  request: Omit<
    LabScanRequest,
    | 'reference'
    | 'userId'
    | 'patientId'
    | 'status'
    | 'createdAt'
    | 'clarifications'
    | 'revision'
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
    @InjectModel(Consent.name) private readonly consents: Model<Consent>,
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
    const savedPatient = await this.patients
      .findOneAndUpdate(
        { ownerUserId: userId, ...patient },
        { $setOnInsert: { ownerUserId: userId, ...patient } },
        { upsert: true, returnDocument: 'after', session },
      )
      .orFail();

    const [saved] = await this.requests.create(
      [
        {
          ...request,
          userId,
          patientId: savedPatient._id,
          reference: await this.freeReference(session),
          status: 'submitted',
        },
      ],
      { session },
    );

    await this.consents.insertMany(
      consents.map((consent) => ({
        ...consent,
        userId,
        patientId: savedPatient._id,
        requestId: saved._id,
        givenAt: at,
      })),
      { session },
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
