import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { AuditAction } from '../audit/audit-log.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { User } from '../auth/user.schema.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import { StatusEvent } from '../lab-scan-requests/status-event.schema.js';

const shown = 6;

export interface Activity {
  at: string;
  by: 'team' | 'place' | 'patient';
  /** Only for the team. Patients and places are never named here. */
  email: string | null;
  action: AuditAction | `request_${RequestStatus}`;
  /** The request it was about, such as YC-482175. */
  reference: string | null;
}

/** The latest steps of requests, and of the log of who opened or changed what. */
@Injectable()
export class RecentActivityService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async latest(): Promise<Activity[]> {
    const [events, entries] = await Promise.all([
      this.connection
        .model<StatusEvent>(StatusEvent.name)
        .find()
        .sort({ at: -1, _id: -1 })
        .limit(shown)
        .lean(),
      this.audit.list(),
    ]);
    const requests = await this.connection
      .model<LabScanRequest>(LabScanRequest.name)
      .find({ _id: { $in: events.map(({ requestId }) => requestId) } })
      .select('reference')
      .lean();
    const references = new Map(
      requests.map(({ _id, reference }) => [_id.toString(), reference]),
    );
    const rows = [
      ...events.map(({ at, actorUserId, to, requestId }) => ({
        at,
        actorUserId,
        action: `request_${to}` as const,
        reference: references.get(requestId.toString()) ?? null,
      })),
      ...entries.slice(0, shown).map(({ at, actorUserId, action, entity }) => ({
        at,
        actorUserId,
        action,
        reference: /^Y[A-Z]-\d{6}$/.test(entity) ? entity : null,
      })),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, shown);

    const users = await this.connection
      .model<User>(User.name)
      .find({ _id: { $in: rows.map(({ actorUserId }) => actorUserId) } })
      .select('email roles')
      .lean();
    const byId = new Map(users.map((user) => [user._id.toString(), user]));
    return rows.map(({ at, actorUserId, action, reference }) => {
      const user = byId.get(actorUserId.toString());
      const by = whoIs(user?.roles);
      return {
        at: at.toISOString(),
        by,
        email: by === 'team' ? (user?.email ?? null) : null,
        action,
        reference,
      };
    });
  }
}

function whoIs(roles: User['roles'] = ['patient']): Activity['by'] {
  if (roles.includes('patient')) return 'patient';
  return roles.includes('provider') ? 'place' : 'team';
}
