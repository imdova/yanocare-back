import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { UsersService } from '../auth/users.service.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import {
  RequestWorkflow,
  type RequestChange,
} from '../lab-scan-requests/request-workflow.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { nextStepOf } from './next-step.js';
import type {
  ChangeDue,
  CloseRequest,
  HandOver,
} from './operations.schemas.js';
import { TeamEvent } from './team-event.schema.js';

type Details = Pick<
  TeamEvent,
  'kind' | 'toUserId' | 'dueAt' | 'text' | 'closeReason'
>;

/** Who follows a request, until when, and what colleagues tell each other. */
@Injectable()
export class RequestTeamService {
  constructor(
    @InjectModel(TeamEvent.name) private readonly events: Model<TeamEvent>,
    private readonly workflow: RequestWorkflow,
    private readonly users: UsersService,
    private readonly bookings: BookingsService,
    private readonly records: PatientRecords,
    personalData: PersonalData,
  ) {
    personalData.add({
      name: 'teamNotes',
      export: (userId) => this.exportFor(userId),
      erase: (userId) => this.eraseFor(userId),
    });
  }

  listEvents(requestId: Types.ObjectId): Promise<TeamEvent[]> {
    return this.events.find({ requestId }).sort({ at: 1, _id: 1 }).lean();
  }

  /** Only when nobody in the team has it. */
  async take(actorUserId: Types.ObjectId, reference: string): Promise<void> {
    if (!(await this.takeIfFree(actorUserId, reference))) {
      throw new ApiException('request_taken');
    }
  }

  /** Whoever starts the work on a free request follows it from then on. */
  async takeIfFree(
    actorUserId: Types.ObjectId,
    reference: string,
  ): Promise<boolean> {
    const team = await this.users.followers();
    return this.workflow.change({ reference }, async (change) => {
      const owner = change.request.ownerUserId;
      if (owner?.equals(actorUserId)) return true;
      if (team.some(({ id }) => id === owner?.toString())) return false;
      change.request.ownerUserId = actorUserId;
      await this.save(change, actorUserId, { kind: 'taken' });
      return true;
    });
  }

  async handOver(
    actorUserId: Types.ObjectId,
    reference: string,
    { userId, note }: HandOver,
  ): Promise<void> {
    const team = await this.users.followers();
    if (!team.some(({ id }) => id === userId)) {
      throw new ApiException('colleague_not_found');
    }
    const toUserId = new Types.ObjectId(userId);
    await this.workflow.change({ reference }, async (change) => {
      requireOpen(change);
      if (change.request.ownerUserId?.equals(toUserId)) return;
      change.request.ownerUserId = toUserId;
      await this.save(change, actorUserId, {
        kind: 'handed',
        toUserId,
        text: note,
      });
    });
  }

  /** Holds for the current step. The next one starts with its usual time. */
  async changeDue(
    actorUserId: Types.ObjectId,
    reference: string,
    { dueAt, reason }: ChangeDue,
  ): Promise<void> {
    await this.workflow.change({ reference }, async (change) => {
      requireOpen(change);
      change.request.dueAt = dueAt;
      await this.save(change, actorUserId, {
        kind: 'due_changed',
        dueAt,
        text: reason,
      });
    });
  }

  async addNote(
    actorUserId: Types.ObjectId,
    reference: string,
    text: string,
  ): Promise<void> {
    await this.workflow.change({ reference }, (change) =>
      this.save(change, actorUserId, { kind: 'note', text }),
    );
  }

  async close(
    actorUserId: Types.ObjectId,
    reference: string,
    { reason, text }: CloseRequest,
  ): Promise<void> {
    const request = await this.bookings.closeRequest(actorUserId, reference);
    await this.events.create({
      requestId: request._id,
      actorUserId,
      kind: 'closed',
      closeReason: reason,
      text,
      at: new Date(),
    });
  }

  private async save(
    { request, session }: RequestChange,
    actorUserId: Types.ObjectId,
    details: Details,
  ): Promise<void> {
    await request.save({ session });
    await this.events.create(
      [{ requestId: request._id, actorUserId, at: new Date(), ...details }],
      { session },
    );
  }

  /** What is written about a person is part of what they may ask for. */
  private async exportFor(userId: Types.ObjectId): Promise<object[]> {
    const requests = await this.records.allRequests(userId);
    const references = new Map(
      requests.map(({ _id, reference }) => [_id.toString(), reference]),
    );
    const events = await this.events
      .find({
        requestId: { $in: requests.map(({ _id }) => _id) },
        text: { $exists: true },
      })
      .sort({ at: 1 })
      .lean();
    return events.map(({ requestId, text, at }) => ({
      request: references.get(requestId.toString()),
      text,
      at,
    }));
  }

  private async eraseFor(userId: Types.ObjectId): Promise<void> {
    const requests = await this.records.allRequests(userId);
    const about = { requestId: { $in: requests.map(({ _id }) => _id) } };
    await this.events.deleteMany({ ...about, kind: 'note' });
    await this.events.updateMany(about, { $unset: { text: 1 } });
  }
}

function requireOpen({ request }: RequestChange): void {
  if (!nextStepOf(request)) throw new ApiException('request_changed');
}
