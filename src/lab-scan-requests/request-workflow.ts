import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Connection, Model, Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import {
  LabScanRequest,
  type LabScanRequestDocument,
} from './lab-scan-request.schema.js';
import type { RequestStatus } from './request-status.js';
import { StatusEvent } from './status-event.schema.js';

/** Which request to change. Give `userId` whenever a patient is asking. */
export interface RequestFilter {
  reference?: string;
  _id?: Types.ObjectId;
  userId?: Types.ObjectId;
}

export interface RequestChange {
  request: LabScanRequestDocument;
  session: ClientSession;
}

/** The only way to change a request after it is submitted. */
@Injectable()
export class RequestWorkflow {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(LabScanRequest.name)
    private readonly requests: Model<LabScanRequest>,
    @InjectModel(StatusEvent.name)
    private readonly statusEvents: Model<StatusEvent>,
  ) {}

  /**
   * Runs `work` in one transaction. Raising the revision first makes two
   * changes to the same request run one after the other, never side by side.
   */
  change<T>(
    filter: RequestFilter,
    work: (change: RequestChange) => Promise<T>,
  ): Promise<T> {
    return this.connection.transaction(async (session) => {
      const request = await this.requests.findOneAndUpdate(
        filter,
        { $inc: { revision: 1 } },
        { session, returnDocument: 'after' },
      );
      if (!request) throw new ApiException('request_not_found');
      return work({ request, session });
    });
  }

  /** Saves the request with its new status, and records who moved it and why. */
  async moveTo(
    { request, session }: RequestChange,
    to: RequestStatus,
    actorUserId: Types.ObjectId,
    reason?: string,
  ): Promise<void> {
    const from = request.status;
    request.status = to;
    if (from !== to) {
      request.statusSince = new Date();
      request.dueAt = undefined;
    }
    await request.save({ session });
    if (from === to && !reason) return;
    await this.statusEvents.create(
      [
        {
          requestId: request._id,
          from,
          to,
          actorUserId,
          reason,
          at: new Date(),
        },
      ],
      { session },
    );
  }
}

/** Refuses a step that does not follow from where the request is now. */
export function requireStatus(
  request: Pick<LabScanRequestDocument, 'status'>,
  ...allowed: RequestStatus[]
): void {
  if (!allowed.includes(request.status)) {
    throw new ApiException('request_changed');
  }
}
