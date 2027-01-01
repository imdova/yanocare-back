import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { PrivateFiles } from '../infrastructure/files/private-files.js';
import { Attachment } from './attachment.schema.js';
import { Consent } from './consent.schema.js';
import {
  LabScanRequest,
  type LabScanRequestDocument,
} from './lab-scan-request.schema.js';
import { Patient } from './patient.schema.js';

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

  people(userId: Types.ObjectId): Promise<Patient[]> {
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

  /** Recorded beside the consent it takes back. Nothing is overwritten. */
  async recordWithdrawal(request: LabScanRequestDocument): Promise<void> {
    await this.consents.create({
      userId: request.userId,
      patientId: request.patientId,
      requestId: request._id,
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
