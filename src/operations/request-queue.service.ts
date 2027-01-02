import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService, type Actor } from '../auth/users.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { BookingsRepository } from '../bookings/bookings.repository.js';
import {
  toStaffBookingResponse,
  type StaffBookingResponse,
} from '../bookings/staff-booking.response.js';
import { PrivateFiles } from '../infrastructure/files/private-files.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  shownStatus,
  toItemResponse,
  type ItemResponse,
} from '../lab-scan-requests/lab-scan-request.response.js';
import type { LabScanRequestDocument } from '../lab-scan-requests/lab-scan-request.schema.js';
import { LabScanRequestsRepository } from '../lab-scan-requests/lab-scan-requests.repository.js';
import type { RequestStatus } from '../lab-scan-requests/request-status.js';
import {
  toOffersResponse,
  type OffersResponse,
} from '../offers/offers.response.js';
import { OffersService } from '../offers/offers.service.js';
import { toBranchResponse } from '../providers/branch.response.js';
import { ProvidersService } from '../providers/providers.service.js';
import {
  TeamRulesService,
  type Deadline,
} from '../team-rules/team-rules.service.js';
import { dueAtOf, nextStepOf, type NextStep } from './next-step.js';
import {
  queueGroups,
  type OwnerFilter,
  type QueueGroup,
} from './operations.schemas.js';
import { requestSteps, type RequestStep } from './request-steps.js';
import { RequestTeamService } from './request-team.service.js';

/** Who has to do the next step. */
const statusesOf: Record<QueueGroup, RequestStatus[]> = {
  ours: ['submitted', 'in_review'],
  patient: ['needs_answer', 'quoted'],
  places: ['accepted'],
  booked: ['confirmed'],
  done: ['completed', 'no_show', 'cancelled'],
};

export interface QueueRow {
  reference: string;
  status: RequestStatus;
  statusSince: string;
  area: LocalizedText | null;
  itemCount: number;
  attachmentCount: number;
  nextStep: NextStep | null;
  /** When the next step should be done. Null when nothing is left. */
  dueAt: string | null;
  /** Null when nobody in the team follows it. */
  owner: { id: string; name: string; isMe: boolean } | null;
}

export interface StepResponse extends Actor {
  kind: RequestStep['kind'];
  at: string;
  note: string | null;
  /** The colleague who got the request. */
  to: string | null;
  dueAt: string | null;
  code: string | null;
}

interface RowContext {
  areas: Map<string, LocalizedText>;
  team: Map<string, string>;
  me: Types.ObjectId;
  /** Requests where the patient has to answer a new time. */
  patientDecides: Set<string>;
  deadline: Deadline;
}

export interface QueueResponse {
  counts: Record<QueueGroup, number>;
  requests: QueueRow[];
}

export interface RequestFileResponse extends QueueRow {
  createdAt: string;
  /** `id` opens the patient's file, which asks for a reason. */
  patient: { id: string; name: string; mobile: string; isMinor: boolean };
  /** The place the patient started from, if it is still there. */
  wantedPlace: { provider: LocalizedText; branch: LocalizedText } | null;
  preferredDate: string | null;
  homeCollection: boolean;
  homeAddress: string | null;
  items: ItemResponse[];
  /** What the next offers must cover. */
  itemsToOffer: ItemResponse[];
  attachments: { id: string; type: string }[];
  questions: { question: string; answer: string | null }[];
  offers: OffersResponse | null;
  bookings: StaffBookingResponse[];
  /** Everything that happened, oldest first. */
  steps: StepResponse[];
  /** Between colleagues, newest first. */
  notes: { text: string; at: string; name: string | null }[];
}

/** What the operations team sees. */
@Injectable()
export class RequestQueueService {
  constructor(
    private readonly requests: LabScanRequestsRepository,
    private readonly bookings: BookingsRepository,
    private readonly offers: OffersService,
    private readonly areas: AreasService,
    private readonly users: UsersService,
    private readonly files: PrivateFiles,
    private readonly audit: AuditService,
    private readonly team: RequestTeamService,
    private readonly rules: TeamRulesService,
    private readonly providers: ProvidersService,
  ) {}

  /** Open work shows the closest deadline first. Finished work shows the newest. */
  async list(
    me: Types.ObjectId,
    group: QueueGroup,
    owner: OwnerFilter = 'all',
  ): Promise<QueueResponse> {
    const team = await this.teamNames();
    const ofOwner = {
      all: {},
      mine: { ownerUserId: me },
      none: {
        ownerUserId: {
          $nin: [...team.keys()].map((id) => new Types.ObjectId(id)),
        },
      },
    }[owner];
    const isDone = group === 'done';
    const [requests, counts, areas, deadline] = await Promise.all([
      this.requests.listByStatus(statusesOf[group], isDone ? -1 : 1, ofOwner),
      this.requests.countByStatus(),
      this.areas.namesById(),
      this.rules.deadlines(),
    ]);
    const patientDecides = await this.bookings.withNewTime(
      requests.map(({ _id }) => _id),
    );
    const rows = requests.map((request) =>
      toRow(request, { areas, team, me, patientDecides, deadline }),
    );
    const count = (name: QueueGroup) =>
      statusesOf[name].reduce((sum, s) => sum + (counts.get(s) ?? 0), 0);
    return {
      counts: Object.fromEntries(
        queueGroups.map((name) => [name, count(name)]),
      ) as Record<QueueGroup, number>,
      requests: isDone ? rows : rows.sort(byDueAt),
    };
  }

  async get(
    me: Types.ObjectId,
    reference: string,
  ): Promise<RequestFileResponse> {
    const request = await this.requests.findByReference(reference);
    if (!request) throw new ApiException('request_not_found');
    const [
      contacts,
      mobile,
      attachments,
      bookings,
      quote,
      toOffer,
      areas,
      team,
      patientDecides,
      deadline,
    ] = await Promise.all([
      this.requests.contacts([request._id]),
      this.users.mobileOf(request.userId),
      this.requests.listAttachments(request._id),
      this.bookings.listForRequest(request._id),
      this.offers.newest(request._id),
      this.offers.itemsToOffer(request),
      this.areas.namesById(),
      this.teamNames(),
      this.bookings.withNewTime([request._id]),
      this.rules.deadlines(),
    ]);
    const contact = contacts.get(request._id.toString());
    const name = contact?.name ?? '';
    const isMinor = contact?.isMinor ?? false;
    const homeAddress = request.homeAddress ?? null;
    return {
      ...toRow(request, { areas, team, me, patientDecides, deadline }),
      createdAt: request.createdAt.toISOString(),
      patient: { id: request.userId.toString(), name, mobile, isMinor },
      wantedPlace: await this.placeOf(request.wantedBranchId),
      preferredDate: request.preferredDate ?? null,
      homeCollection: request.homeCollection,
      homeAddress,
      items: request.items.map(toItemResponse),
      itemsToOffer: toOffer.map(toItemResponse),
      attachments: attachments.map(({ _id, type }) => ({
        id: _id.toString(),
        type,
      })),
      questions: request.clarifications.map(({ questionAr, answer }) => ({
        question: questionAr,
        answer: answer ?? null,
      })),
      offers:
        quote && request.status === 'quoted' ? toOffersResponse(quote) : null,
      bookings: bookings.map((booking) =>
        toStaffBookingResponse(booking, { name, mobile, homeAddress, isMinor }),
      ),
      ...(await this.history(request, attachments)),
    };
  }

  private async placeOf(
    branchId?: Types.ObjectId,
  ): Promise<RequestFileResponse['wantedPlace']> {
    if (!branchId) return null;
    const [place] = await this.providers.listBranches({ _id: branchId });
    if (!place) return null;
    const { provider, branch } = toBranchResponse(place);
    return { provider, branch };
  }

  private async history(
    request: LabScanRequestDocument,
    attachments: { _id: Types.ObjectId }[],
  ): Promise<Pick<RequestFileResponse, 'steps' | 'notes'>> {
    const [events, team, views] = await Promise.all([
      this.requests.listStatusEvents(request._id),
      this.team.listEvents(request._id),
      attachments.length > 0
        ? this.audit.list(...attachments.map(({ _id }) => _id.toString()))
        : [],
    ]);
    const questions = request.clarifications;
    const steps = requestSteps({ events, questions, team, views });
    const notes = team.filter(({ kind }) => kind === 'note');
    const actors = await this.users.actorsOf([
      ...[...steps, ...notes].map(({ actorUserId }) => actorUserId),
      ...steps.flatMap(({ toUserId }) => toUserId ?? []),
    ]);
    return {
      steps: steps.map(
        ({ kind, at, actorUserId, note, toUserId, dueAt, code }) => ({
          kind,
          at: at.toISOString(),
          ...actors(actorUserId),
          note,
          to: toUserId ? actors(toUserId).name : null,
          dueAt: dueAt?.toISOString() ?? null,
          code: code ?? null,
        }),
      ),
      notes: notes
        .map(({ text = '', at, actorUserId }) => ({
          text,
          at: at.toISOString(),
          name: actors(actorUserId).name,
        }))
        .reverse(),
    };
  }

  private async teamNames(): Promise<Map<string, string>> {
    const team = await this.users.followers();
    return new Map(team.map(({ id, name }) => [id, name]));
  }

  /** Every view is written down before the file is opened. */
  async openPrescription(
    actor: UserDocument,
    id: string,
  ): Promise<{ content: Buffer; type: string }> {
    const attachment = await this.requests.findAttachment(id);
    if (!attachment) throw new ApiException('not_found');
    await this.audit.record(actor._id, 'prescription_viewed', id);
    return {
      content: await this.files.read(attachment.fileKey),
      type: attachment.type,
    };
  }
}

function toRow(
  request: LabScanRequestDocument,
  { areas, team, me, patientDecides, deadline }: RowContext,
): QueueRow {
  const id = request.ownerUserId?.toString() ?? '';
  const name = team.get(id);
  const status = shownStatus(request);
  return {
    reference: request.reference,
    status,
    statusSince: request.statusSince.toISOString(),
    area: areas.get(request.areaId.toString()) ?? null,
    itemCount: request.items.length,
    attachmentCount: request.attachmentCount,
    nextStep: nextStepOf(
      { status, items: request.items },
      patientDecides.has(request._id.toString()),
    ),
    dueAt: dueAtOf(request, deadline)?.toISOString() ?? null,
    owner: name === undefined ? null : { id, name, isMe: id === me.toString() },
  };
}

/** Requests without a deadline come last. */
function byDueAt(a: QueueRow, b: QueueRow): number {
  return (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9');
}
