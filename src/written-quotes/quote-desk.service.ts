import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService, type Actor } from '../auth/users.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  TeamRulesService,
  type Deadline,
} from '../team-rules/team-rules.service.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { cairoDate } from '../shared/cairo-date.js';
import {
  toQuoteResponse,
  type QuoteRequestResponse,
} from './quote-request.response.js';
import {
  QuoteRequest,
  type AskedState,
  type CallResult,
} from './quote-request.schema.js';
import { inTurn, isExpired } from './quote-turns.js';
import { quoteSteps, type QuoteStepKind } from './quote-steps.js';
import { quoteTurns, type QuoteTurn } from './written-quotes.schemas.js';

export interface QuoteRow extends Pick<
  QuoteRequest,
  'reference' | 'service' | 'need' | 'when' | 'status'
> {
  careType: string | null;
  statusSince: string;
  /** When the next step is late. Null when it has no limit. */
  dueAt: string | null;
  area: LocalizedText | null;
  askedCount: number;
  quoteCount: number;
  /** Every quote is past its date, so the patient cannot choose. */
  isExpired: boolean;
}

export interface QuoteFile extends QuoteRequestResponse {
  area: LocalizedText | null;
  files: { id: string; type: string }[];
  isExpired: boolean;
  /** `id` opens the patient's file, which asks for a reason. */
  patient: { id: string; name: string; mobile: string };
  asked: { id: string; name: string; state: AskedState; askedAt: string }[];
  /** Everything that happened, oldest first. */
  steps: (Actor & {
    kind: QuoteStepKind;
    at: string;
    place: string | null;
    result: CallResult | null;
    note: string | null;
  })[];
}

/** The first quotes, and the call that the patient asked for. */
function dueAtOf(
  { status, statusSince }: Pick<QuoteRequest, 'status' | 'statusSince'>,
  deadline: Deadline,
): Date | null {
  if (status === 'submitted') return deadline('quote', statusSince);
  return status === 'chosen' ? deadline('quoteCall', statusSince) : null;
}

/** What our own team sees of surgery and home care requests. */
@Injectable()
export class QuoteDeskService {
  constructor(
    @InjectModel(QuoteRequest.name)
    private readonly requests: Model<QuoteRequest>,
    private readonly records: PatientRecords,
    private readonly users: UsersService,
    private readonly areas: AreasService,
    private readonly audit: AuditService,
    private readonly rules: TeamRulesService,
  ) {}

  /** The longest wait first. Finished requests show the newest. */
  async list(
    turn: QuoteTurn,
  ): Promise<{ counts: Record<QuoteTurn, number>; requests: QuoteRow[] }> {
    const today = cairoDate(new Date());
    const [requests, areas, deadline, ...counts] = await Promise.all([
      this.requests
        .find(inTurn(turn, today))
        .sort({ statusSince: turn === 'done' ? -1 : 1 })
        .limit(100),
      this.areas.namesById(),
      this.rules.deadlines(),
      ...quoteTurns.map((name) =>
        this.requests.countDocuments(inTurn(name, today)),
      ),
    ]);
    return {
      counts: Object.fromEntries(
        quoteTurns.map((name, index) => [name, counts[index]]),
      ) as Record<QuoteTurn, number>,
      requests: requests.map((request) => ({
        reference: request.reference,
        service: request.service,
        need: request.need,
        careType: request.care?.type ?? null,
        when: request.when,
        status: request.status,
        statusSince: request.statusSince.toISOString(),
        dueAt: dueAtOf(request, deadline)?.toISOString() ?? null,
        area: areas.get(request.areaId.toString()) ?? null,
        askedCount: request.asked.length,
        quoteCount: request.quotes.length,
        isExpired: isExpired(request, today),
      })),
    };
  }

  async get(reference: string): Promise<QuoteFile> {
    const request = await this.requests.findOne({ reference });
    if (!request) throw new ApiException('order_not_found');
    const steps = quoteSteps(request, await this.audit.list(reference));
    const [areas, names, mobile, actors] = await Promise.all([
      this.areas.namesById(),
      this.records.namesOf([request.patientId]),
      this.users.mobileOf(request.userId),
      this.users.actorsOf(steps.map(({ actorUserId }) => actorUserId)),
    ]);
    return {
      ...toQuoteResponse(request),
      area: areas.get(request.areaId.toString()) ?? null,
      files: request.files.map(({ _id, type }) => ({
        id: _id.toString(),
        type,
      })),
      isExpired: isExpired(request, cairoDate(new Date())),
      patient: {
        id: request.userId.toString(),
        name: names.get(request.patientId.toString()) ?? '',
        mobile,
      },
      asked: request.asked.map(({ _id, name, state, askedAt }) => ({
        id: _id.toString(),
        name,
        state,
        askedAt: askedAt.toISOString(),
      })),
      steps: steps.map(({ at, actorUserId, ...step }) => ({
        ...step,
        at: at.toISOString(),
        ...actors(actorUserId),
      })),
    };
  }
}
