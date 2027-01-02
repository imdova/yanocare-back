import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter, Types } from 'mongoose';
import { UsersService, type Actor } from '../auth/users.service.js';
import { normalizeSearchText } from '../catalogue/search-text.js';
import type { DoctorDocument } from '../doctors/doctor.schema.js';
import { DoctorsService } from '../doctors/doctors.service.js';
import { specialties } from '../doctors/specialties.js';
import { TeamRulesService } from '../team-rules/team-rules.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  DoctorAnswer,
  type DoctorAnswerDocument,
} from './doctor-answer.schema.js';
import {
  DoctorQuestion,
  type QuestionEventKind,
} from './doctor-question.schema.js';
import {
  questionTurns,
  type QuestionTurn,
} from './doctor-questions.schemas.js';
import {
  DoctorQuestionsService,
  type AnswerResponse,
  type QuestionResponse,
} from './doctor-questions.service.js';
import { mostAlike } from './most-alike.js';

/** Medical advice changes, so a doctor reads each public answer every year. */
const reviewedFor = 365 * 24 * 60 * 60 * 1000;
const reviewLimit = () => new Date(Date.now() - reviewedFor);

interface QuestionState {
  /** When the next step started to wait. */
  since: string;
  /** When an answer is late. Null when nobody waits for one. */
  dueAt: string | null;
  /** The doctor who has it, or who answered it. */
  doctor: LocalizedText | null;
  sentAt: string | null;
  closedAt: string | null;
  /** It is public, and no doctor has read it for a year. */
  needsReview: boolean;
}

export interface QuestionRow extends QuestionResponse, QuestionState {}

export interface QuestionFile extends QuestionRow {
  doctorSlug: string | null;
  /** Verified doctors. The same specialty comes first. */
  doctors: {
    slug: string;
    name: LocalizedText;
    specialty: LocalizedText;
    isSameSpecialty: boolean;
    /** Questions that wait for this doctor now. */
    waiting: number;
  }[];
  /** Public answers that may already say the same. */
  similar: AnswerResponse[];
  /** Everything that happened, oldest first. */
  steps: (Actor & {
    kind: QuestionEventKind | 'asked';
    at: string;
    doctor: LocalizedText | null;
  })[];
}

const nameOf = (doctor?: DoctorDocument): LocalizedText | null =>
  doctor ? { ar: doctor.nameAr, en: doctor.nameEn } : null;

/** What our own team sees of the questions. Nothing here says who asked. */
@Injectable()
export class QuestionDeskService {
  constructor(
    @InjectModel(DoctorQuestion.name)
    private readonly rows: Model<DoctorQuestion>,
    @InjectModel(DoctorAnswer.name)
    private readonly answers: Model<DoctorAnswer>,
    private readonly questions: DoctorQuestionsService,
    private readonly doctors: DoctorsService,
    private readonly users: UsersService,
    private readonly rules: TeamRulesService,
  ) {}

  /**
   * The longest wait first, and patients before answers that only need a
   * review. What is finished shows the newest.
   */
  async list(turn: QuestionTurn): Promise<{
    counts: Record<QuestionTurn, number>;
    questions: QuestionRow[];
  }> {
    const filters = await this.turnFilters();
    const isWaiting = turn === 'team' || turn === 'doctor';
    const [found, ...counts] = await Promise.all([
      this.rows
        .find(filters[turn])
        .sort({ createdAt: isWaiting ? 1 : -1 })
        .limit(200),
      ...questionTurns.map((name) => this.rows.countDocuments(filters[name])),
    ]);
    const questions = await this.toRows(found);
    questions.sort(
      (a, b) =>
        Number(a.needsReview) - Number(b.needsReview) ||
        a.since.localeCompare(b.since),
    );
    return {
      counts: Object.fromEntries(
        questionTurns.map((name, index) => [name, counts[index]]),
      ) as Record<QuestionTurn, number>,
      questions: isWaiting ? questions : questions.reverse(),
    };
  }

  async get(id: string): Promise<QuestionFile> {
    const question = await this.rows.findById(id);
    if (!question) throw new ApiException('not_found');
    const { doctorId, events, specialty } = question;
    const [[row], choices, similar, actors, named] = await Promise.all([
      this.toRows([question]),
      this.choices(question),
      this.similar(question),
      this.users.actorsOf(events.map(({ actorUserId }) => actorUserId)),
      this.doctorsById(events.flatMap((event) => event.doctorId ?? [])),
    ]);
    return {
      ...row,
      doctorSlug:
        named.get(doctorId?.toString() ?? '')?.slug ??
        row.answer?.doctor?.slug ??
        null,
      doctors: choices
        .map(({ doctor, waiting }) => ({
          slug: doctor.slug,
          name: { ar: doctor.nameAr, en: doctor.nameEn },
          specialty: specialties[doctor.specialty].name,
          isSameSpecialty: doctor.specialty === specialty,
          waiting,
        }))
        .sort(
          (a, b) =>
            Number(b.isSameSpecialty) - Number(a.isSameSpecialty) ||
            a.waiting - b.waiting,
        ),
      similar,
      steps: [
        {
          kind: 'asked',
          at: question.createdAt.toISOString(),
          doctor: null,
          by: 'patient',
          name: null,
        },
        ...events.map((event) => ({
          kind: event.kind,
          at: event.at.toISOString(),
          doctor: nameOf(named.get(event.doctorId?.toString() ?? '')),
          ...actors(event.actorUserId),
        })),
      ],
    };
  }

  /** Each question is in one turn only. */
  private async turnFilters(): Promise<
    Record<QuestionTurn, QueryFilter<DoctorQuestion>>
  > {
    const [shared, old] = await Promise.all([
      this.publicIds({ $gte: reviewLimit() }),
      this.publicIds({ $lt: reviewLimit() }),
    ]);
    const open = { answerId: null, closedAt: null };
    return {
      team: { $or: [{ ...open, doctorId: null }, { answerId: { $in: old } }] },
      doctor: { ...open, doctorId: { $ne: null } },
      published: { answerId: { $in: shared } },
      private: { answerId: { $ne: null, $nin: [...shared, ...old] } },
      closed: { closedAt: { $ne: null } },
    };
  }

  private async publicIds(
    reviewedAt: { $gte: Date } | { $lt: Date },
  ): Promise<Types.ObjectId[]> {
    const found = await this.answers
      .find({ isPublic: true, reviewedAt })
      .select('_id')
      .lean();
    return found.map(({ _id }) => _id);
  }

  private async toRows(
    rows: Parameters<DoctorQuestionsService['toQuestions']>[0],
  ): Promise<QuestionRow[]> {
    const [questions, deadline, doctors] = await Promise.all([
      this.questions.toQuestions(rows),
      this.rules.deadlines(),
      this.doctorsById(rows.flatMap(({ doctorId }) => doctorId ?? [])),
    ]);
    return questions.map((question, index) => {
      const { doctorId, sentAt, closedAt } = rows[index];
      const { answer, askedAt } = question;
      const sent = sentAt?.toISOString() ?? null;
      const closed = closedAt?.toISOString() ?? null;
      const reviewOn = answer?.isPublic
        ? new Date(Date.parse(answer.reviewedAt) + reviewedFor)
        : null;
      const needsReview = reviewOn !== null && reviewOn < new Date();
      const dueAt =
        answer || closed
          ? null
          : sentAt
            ? deadline('doctorAnswer', sentAt)
            : deadline('question', new Date(askedAt));
      return {
        ...question,
        since: needsReview
          ? reviewOn.toISOString()
          : (closed ?? answer?.reviewedAt ?? sent ?? askedAt),
        dueAt: dueAt?.toISOString() ?? null,
        doctor:
          nameOf(doctors.get(doctorId?.toString() ?? '')) ??
          answer?.doctor?.name ??
          null,
        sentAt: sent,
        closedAt: closed,
        needsReview,
      };
    });
  }

  private async doctorsById(
    ids: Types.ObjectId[],
  ): Promise<Map<string, DoctorDocument>> {
    const doctors = await this.doctors.listDoctors({ _id: { $in: ids } });
    return new Map(doctors.map((doctor) => [doctor._id.toString(), doctor]));
  }

  /** Empty once it is closed, because nobody will answer it. */
  private async choices({
    closedAt,
  }: DoctorQuestion): Promise<{ doctor: DoctorDocument; waiting: number }[]> {
    if (closedAt) return [];
    const [doctors, loads] = await Promise.all([
      this.doctors.listDoctors({ verified: true }),
      this.rows.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { answerId: null, closedAt: null, doctorId: { $ne: null } } },
        { $group: { _id: '$doctorId', count: { $sum: 1 } } },
      ]),
    ]);
    const waiting = new Map(
      loads.map(({ _id, count }) => [_id.toString(), count]),
    );
    return doctors.map((doctor) => ({
      doctor,
      waiting: waiting.get(doctor._id.toString()) ?? 0,
    }));
  }

  private async similar({
    text,
    specialty,
    answerId,
  }: DoctorQuestion): Promise<AnswerResponse[]> {
    const shared: DoctorAnswerDocument[] = await this.answers
      .find({ isPublic: true, specialty, _id: { $ne: answerId } })
      .sort({ reviewedAt: -1 })
      .limit(200);
    return this.questions.toAnswers(
      mostAlike(normalizeSearchText(text), shared, 3),
    );
  }
}
