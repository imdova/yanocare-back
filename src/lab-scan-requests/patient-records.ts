import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model, Types } from 'mongoose';
import { isDuplicateKey } from '../infrastructure/database/is-duplicate-key.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { PrivateFiles } from '../infrastructure/files/private-files.js';
import { guardianPrefix } from './health-consent.js';
import { Attachment } from './attachment.schema.js';
import { Consent } from './consent.schema.js';
import {
  LabScanRequest,
  type LabScanRequestDocument,
} from './lab-scan-request.schema.js';
import { Patient, type PatientDocument } from './patient.schema.js';

export const erasedName = '—';

/** What we hold about the people on one account, and how it is erased. */
@Injectable()
export class PatientRecords {
  constructor(
    @InjectModel(LabScanRequest.name)
    private readonly requests: Model<LabScanRequest>,
    @InjectModel(Patient.name) private readonly patients: Model<Patient>,
    @InjectModel(Consent.name) private readonly consents: Model<Consent>,
    @InjectModel(Attachment.name)
    private readonly attachments: Model<Attachment>,
    private readonly files: PrivateFiles,
  ) {}

  /** Hidden ones too, for a copy of everything that we hold. */
  everyone(userId: Types.ObjectId): Promise<PatientDocument[]> {
    return this.patients
      .find({ ownerUserId: userId, name: { $not: /^—/ } })
      .sort({ relation: -1, name: 1 })
      .exec();
  }

  allRequests(userId: Types.ObjectId): Promise<LabScanRequestDocument[]> {
    return this.requests.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  allConsents(userId: Types.ObjectId): Promise<Consent[]> {
    return this.consents.find({ userId }).sort({ givenAt: -1 }).exec();
  }

  /** The person a visit is for. The same name is kept once, and comes back. */
  savePerson(
    userId: Types.ObjectId,
    { name, relation }: Pick<Patient, 'name' | 'relation'>,
    session?: ClientSession,
  ): Promise<PatientDocument> {
    const person = { name, relation };
    return this.patients
      .findOneAndUpdate(
        { ownerUserId: userId, ...person },
        {
          $setOnInsert: { ownerUserId: userId, ...person },
          $unset: { hiddenAt: 1 },
        },
        { upsert: true, returnDocument: 'after', session },
      )
      .orFail()
      .exec();
  }

  async rename(
    userId: Types.ObjectId,
    id: string,
    name: string,
  ): Promise<void> {
    try {
      await this.patients.updateOne({ _id: id, ownerUserId: userId }, { name });
    } catch (error) {
      if (isDuplicateKey(error)) throw new ApiException('name_taken');
      throw error;
    }
  }

  async hide(userId: Types.ObjectId, id: string): Promise<void> {
    await this.patients.updateOne(
      { _id: id, ownerUserId: userId },
      { hiddenAt: new Date() },
    );
  }

  async namesOf(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const people = await this.patients.find({ _id: { $in: ids } });
    return new Map(people.map((p) => [p._id.toString(), p.name]));
  }

  /** Of these requests, appointments or orders, the ones for someone under 18. */
  async forMinors(sentIds: Types.ObjectId[]): Promise<Set<string>> {
    const rows = await this.consents
      .find({
        requestId: { $in: sentIds },
        // Every version of the sentence, old ones too.
        textVersion: { $regex: `^${guardianPrefix}` },
      })
      .select('requestId')
      .lean();
    return new Set(rows.map(({ requestId }) => requestId.toString()));
  }

  /** For a form that can be sent twice without a transaction. */
  async recordConsentOnce(
    consent: Pick<Consent, 'userId' | 'requestId' | 'purpose' | 'textVersion'>,
  ): Promise<void> {
    await this.consents.updateOne(
      consent,
      { $setOnInsert: { givenAt: new Date() } },
      { upsert: true },
    );
  }

  async recordConsents(
    about: Pick<Consent, 'userId' | 'patientId' | 'requestId'>,
    consents: Pick<Consent, 'purpose' | 'textVersion'>[],
    session: ClientSession,
  ): Promise<void> {
    await this.consents.insertMany(
      consents.map((consent) => ({
        ...about,
        ...consent,
        givenAt: new Date(),
      })),
      { session },
    );
  }

  /** Recorded beside the consent it takes back. Nothing is overwritten. */
  async recordWithdrawal(
    about: Pick<Consent, 'userId' | 'patientId' | 'requestId'>,
  ): Promise<void> {
    await this.consents.create({
      ...about,
      purpose: 'health_data',
      textVersion: 'withdrawal',
      givenAt: new Date(),
      withdrawn: true,
    });
  }

  /** Removes the prescription itself, not only the link to it. */
  async erasePrescriptions(requestIds: Types.ObjectId[]): Promise<void> {
    const rows = await this.attachments.find({
      requestId: { $in: requestIds },
    });
    for (const row of rows) {
      await this.files.remove(row.fileKey);
      await row.deleteOne();
    }
    await this.requests.updateMany(
      { _id: { $in: requestIds } },
      { attachmentCount: 0 },
    );
  }

  /** Keeps what was asked for and its price, without saying for whom. */
  async eraseIdentity(userId: Types.ObjectId): Promise<void> {
    const requests = await this.requests.find({ userId });
    await this.erasePrescriptions(requests.map(({ _id }) => _id));
    await this.requests.updateMany(
      { userId },
      { $unset: { homeAddress: 1 }, $set: { clarifications: [] } },
    );
    const people = await this.patients.find({ ownerUserId: userId });
    for (const person of people) {
      // The name is part of a unique key, so each one stays different.
      person.name = `${erasedName} ${person._id.toString()}`;
      await person.save();
    }
  }
}
