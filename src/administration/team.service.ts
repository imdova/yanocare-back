import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { AuditService } from '../audit/audit.service.js';
import { Session } from '../auth/session.schema.js';
import type { TeamRole } from '../auth/staff-roles.js';
import { roleOf, TeamAccountsService } from '../auth/team-accounts.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { countBy } from '../infrastructure/database/count-by.js';
import { LabScanRequest } from '../lab-scan-requests/lab-scan-request.schema.js';
import { closedStatuses } from '../lab-scan-requests/request-status.js';

export interface TeamMember {
  id: string;
  /** Empty for people who were added before names were asked for. */
  name: string | null;
  email: string;
  role: TeamRole;
  /** `expired` never used the link, which ended. */
  state: 'active' | 'waiting' | 'expired' | 'closed';
  isMe: boolean;
  addedAt: string;
  /** When the link ends, while it still waits. */
  linkEndsAt: string | null;
  lastSignInAt: string | null;
  isSignedIn: boolean;
  /** Open patient requests that this person follows now. */
  openRequests: number;
  closed: { at: string; by: string | null } | null;
}

/** Everyone who works at Yano Care, and what stands behind each name. */
@Injectable()
export class TeamService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly accounts: TeamAccountsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async list(me: UserDocument): Promise<TeamMember[]> {
    const team = await this.accounts.list();
    const ids = team.map(({ _id }) => _id);
    const gone = team.filter(({ active }) => !active);
    const [followers, sessions, requests, entries] = await Promise.all([
      this.followerIds(),
      countBy(this.connection, Session, 'userId', {
        userId: { $in: ids },
        expiresAt: { $gt: new Date() },
      }),
      countBy(this.connection, LabScanRequest, 'ownerUserId', {
        ownerUserId: { $in: ids },
        status: { $nin: closedStatuses },
      }),
      this.audit.list(...gone.map(({ email }) => email!)),
    ]);
    const closings = entries.filter(({ action }) => action === 'staff_closed');
    const actors = await this.users.actorsOf(
      closings.map(({ actorUserId }) => actorUserId),
    );
    return team.map((user) => {
      const id = user._id.toString();
      const state = stateOf(user);
      // The latest comes first.
      const closing = closings.find(({ entity }) => entity === user.email);
      return {
        id,
        name: user.name ?? null,
        email: user.email!,
        role: roleOf(user),
        state,
        isMe: user._id.equals(me._id),
        addedAt: user.createdAt.toISOString(),
        linkEndsAt:
          state === 'waiting' ? user.inviteExpiresAt!.toISOString() : null,
        lastSignInAt: user.lastSignInAt?.toISOString() ?? null,
        isSignedIn: sessions.has(id),
        openRequests: followers.has(id) ? (requests.get(id) ?? 0) : 0,
        closed:
          state === 'closed' && closing
            ? {
                at: closing.at.toISOString(),
                by: actors(closing.actorUserId).name,
              }
            : null,
      };
    });
  }
  /** Only these keep their requests. The others' are free for the team. */
  private async followerIds(): Promise<Set<string>> {
    const followers = await this.users.followers();
    return new Set(followers.map(({ id }) => id));
  }
}

function stateOf({
  active,
  passwordHash,
  inviteExpiresAt,
}: UserDocument): TeamMember['state'] {
  if (!active) return 'closed';
  if (passwordHash) return 'active';
  return inviteExpiresAt && inviteExpiresAt > new Date()
    ? 'waiting'
    : 'expired';
}
