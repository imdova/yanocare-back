import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { UsersService, type Actor } from '../auth/users.service.js';
import { TeamRulesService } from '../team-rules/team-rules.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { cairoDate, cairoInstant } from '../shared/cairo-date.js';
import {
  enquiryTurns,
  type EnquiryTurn,
  type RecordCall,
} from './enquiries.schemas.js';
import { inTurn } from './enquiry-turns.js';
import {
  callResults,
  Enquiry,
  type CallResult,
  type EnquiryDocument,
  type EnquiryKind,
  type EnquiryTopic,
  type PlaceType,
} from './enquiry.schema.js';

const maxListed = 200;

export interface EnquiryResponse {
  id: string;
  kind: EnquiryKind;
  name: string;
  mobile: string;
  /** Opens the patient's file, which asks for a reason. */
  patientId: string | null;
  message: string;
  topic: EnquiryTopic | null;
  /** As the visitor typed it, so it may not exist. */
  reference: string | null;
  place: {
    name: string;
    type: PlaceType;
    area: LocalizedText | null;
  } | null;
  sentAt: string;
  /** When the next call started to wait. */
  since: string;
  /** When that call is late. Null while none is due. */
  dueAt: string | null;
  /** YYYY-MM-DD */
  callOn: string | null;
  /** The day to call again has come. */
  isDue: boolean;
  answeredAt: string | null;
  /** Every call, oldest first. */
  steps: (Actor & {
    kind: 'called' | 'reopened';
    at: string;
    result: CallResult | null;
    callOn: string | null;
    note: string | null;
  })[];
}

/** The team reads each message and calls back. Nothing is answered in writing. */
@Injectable()
export class EnquiryDeskService {
  constructor(
    @InjectModel(Enquiry.name) private readonly enquiries: Model<Enquiry>,
    private readonly areas: AreasService,
    private readonly users: UsersService,
    private readonly rules: TeamRulesService,
  ) {}

  /** Complaints first, then the longest wait. Finished ones show the newest. */
  async list(turn: EnquiryTurn): Promise<{
    counts: Record<EnquiryTurn, number>;
    messages: EnquiryResponse[];
  }> {
    const today = cairoDate(new Date());
    const [rows, ...counts] = await Promise.all([
      this.enquiries
        .find(inTurn(turn, today))
        .sort(turn === 'done' ? { answeredAt: -1 } : { createdAt: 1 })
        .limit(maxListed),
      ...enquiryTurns.map((name) =>
        this.enquiries.countDocuments(inTurn(name, today)),
      ),
    ]);
    const messages = await this.toResponses(rows, today);
    if (turn === 'later') {
      messages.sort((a, b) => (a.callOn ?? '').localeCompare(b.callOn ?? ''));
    } else if (turn !== 'done') {
      const isComplaint = ({ topic }: EnquiryResponse) =>
        Number(topic === 'complaint');
      messages.sort(
        (a, b) =>
          isComplaint(b) - isComplaint(a) || a.since.localeCompare(b.since),
      );
    }
    return {
      counts: Object.fromEntries(
        enquiryTurns.map((name, index) => [name, counts[index]]),
      ) as Record<EnquiryTurn, number>,
      messages,
    };
  }

  async setTopic(id: string, topic: EnquiryTopic): Promise<void> {
    const { matchedCount } = await this.enquiries.updateOne(
      { _id: id },
      { topic },
    );
    if (matchedCount === 0) throw new ApiException('not_found');
  }

  async recordCall(
    actorUserId: Types.ObjectId,
    id: string,
    input: RecordCall,
  ): Promise<void> {
    const row = await this.require(id);
    if (row.answeredAt) throw new ApiException('request_changed');
    const allowed: readonly CallResult[] = callResults[row.kind];
    if (!allowed.includes(input.result)) {
      throw new ApiException('validation_failed');
    }
    const at = new Date();
    const callOn = 'callOn' in input ? input.callOn : undefined;
    row.set({ callOn, answeredAt: callOn ? null : at });
    row.events.push({ kind: 'called', actorUserId, at, ...input });
    await row.save();
  }

  async reopen(actorUserId: Types.ObjectId, id: string): Promise<void> {
    const row = await this.require(id);
    if (!row.answeredAt) throw new ApiException('request_changed');
    row.set({ answeredAt: null, callOn: undefined });
    row.events.push({ kind: 'reopened', actorUserId, at: new Date() });
    await row.save();
  }

  private async require(id: string): Promise<EnquiryDocument> {
    const row = await this.enquiries.findById(id);
    if (!row) throw new ApiException('not_found');
    return row;
  }

  private async toResponses(
    rows: EnquiryDocument[],
    today: string,
  ): Promise<EnquiryResponse[]> {
    const [areas, deadline, patients, actors] = await Promise.all([
      this.areas.namesById(),
      this.rules.deadlines(),
      this.users.patientIdsOf(rows.map(({ mobile }) => mobile)),
      this.users.actorsOf(
        rows.flatMap(({ events }) =>
          events.map(({ actorUserId }) => actorUserId),
        ),
      ),
    ]);
    return rows.map((row) => {
      const { callOn, answeredAt, placeName, placeType } = row;
      const isDue = !answeredAt && callOn !== undefined && callOn <= today;
      const reopened = row.events.findLast(({ kind }) => kind === 'reopened');
      const since = isDue
        ? cairoInstant(callOn, '00:00')
        : (reopened?.at ?? row.createdAt);
      // A complaint cannot wait for tomorrow.
      const kind =
        row.topic === 'complaint' && !isDue ? 'complaint' : 'message';
      const isOpen = !answeredAt && (isDue || !callOn);
      return {
        id: row._id.toString(),
        kind: row.kind,
        name: row.name,
        mobile: row.mobile,
        patientId: patients.get(row.mobile) ?? null,
        message: row.message,
        topic: row.topic ?? null,
        reference: row.reference ?? null,
        place:
          placeName && placeType
            ? {
                name: placeName,
                type: placeType,
                area: areas.get(String(row.areaId)) ?? null,
              }
            : null,
        sentAt: row.createdAt.toISOString(),
        since: since.toISOString(),
        dueAt: isOpen ? deadline(kind, since).toISOString() : null,
        callOn: callOn ?? null,
        isDue,
        answeredAt: answeredAt?.toISOString() ?? null,
        steps: row.events.map((event) => ({
          kind: event.kind,
          at: event.at.toISOString(),
          result: event.result ?? null,
          callOn: event.callOn ?? null,
          note: event.note ?? null,
          ...actors(event.actorUserId),
        })),
      };
    });
  }
}
