import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import type { PatientDocument } from '../lab-scan-requests/patient.schema.js';
import { SentService } from './sent.service.js';

const maxPeople = 20;

export interface PersonResponse {
  id: string;
  name: string;
  relation: 'self' | 'family';
  /** Places already have this name, so it stays until they finish. */
  isBusy: boolean;
}

/** The patient and the family, so that a name is written only once. */
@Injectable()
export class PeopleService {
  constructor(
    private readonly records: PatientRecords,
    private readonly sent: SentService,
  ) {}

  async list(userId: Types.ObjectId): Promise<PersonResponse[]> {
    const [people, busy] = await Promise.all([
      this.shown(userId),
      this.busyIds(userId),
    ]);
    return people.map(({ _id, name, relation }) => ({
      id: _id.toString(),
      name,
      relation,
      isBusy: busy.has(_id.toString()),
    }));
  }

  /** Each request still asks for the family member's own consent. */
  async addFamily(userId: Types.ObjectId, name: string): Promise<void> {
    if ((await this.shown(userId)).length >= maxPeople) {
      throw new ApiException('too_many_people');
    }
    await this.records.savePerson(userId, { name, relation: 'family' });
  }

  async rename(
    userId: Types.ObjectId,
    id: string,
    name: string,
  ): Promise<void> {
    await this.requireFree(userId, id);
    await this.records.rename(userId, id, name);
  }

  async remove(userId: Types.ObjectId, id: string): Promise<void> {
    await this.requireFree(userId, id);
    await this.records.hide(userId, id);
  }

  private async requireFree(userId: Types.ObjectId, id: string): Promise<void> {
    const person = (await this.list(userId)).find((one) => one.id === id);
    if (!person) throw new ApiException('person_not_found');
    if (person.isBusy) throw new ApiException('person_is_busy');
  }

  private async shown(userId: Types.ObjectId): Promise<PatientDocument[]> {
    const people = await this.records.everyone(userId);
    return people.filter(({ hiddenAt }) => !hiddenAt);
  }

  private async busyIds(userId: Types.ObjectId): Promise<Set<string>> {
    const sent = await this.sent.list(userId);
    return new Set(
      sent.flatMap(({ isOpen, patientId }) => (isOpen && patientId) || []),
    );
  }
}
