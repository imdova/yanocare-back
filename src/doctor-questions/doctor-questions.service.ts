import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { CareServicesService } from '../care-services/care-services.service.js';
import { normalizeSearchText } from '../catalogue/search-text.js';
import type { DoctorDocument } from '../doctors/doctor.schema.js';
import { DoctorsService } from '../doctors/doctors.service.js';
import { specialties, type SpecialtySlug } from '../doctors/specialties.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { healthConsentVersions } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import { PersonalData } from '../personal-data/personal-data.js';
import {
  DoctorAnswer,
  type DoctorAnswerDocument,
} from './doctor-answer.schema.js';
import {
  DoctorQuestion,
  type AgeGroup,
  type DoctorQuestionDocument,
  type QuestionCloseReason,
  type QuestionEventKind,
} from './doctor-question.schema.js';
import type {
  AnswerQuestion,
  AskQuestion,
  SearchAnswers,
} from './doctor-questions.schemas.js';

const service = 'ask-a-doctor';

export interface AnswerResponse {
  id: string;
  specialty: { slug: SpecialtySlug; name: LocalizedText };
  language: 'ar' | 'en';
  question: string;
  answer: string;
  doctor: { slug: string; name: LocalizedText } | null;
  reviewedAt: string;
  /** False when only the patient who asked may read it. */
  isPublic: boolean;
}

export interface QuestionResponse {
  id: string;
  specialty: { slug: SpecialtySlug; name: LocalizedText };
  text: string;
  ageGroup: AgeGroup;
  language: 'ar' | 'en';
  askedAt: string;
  answer: AnswerResponse | null;
  /** Set when nobody will answer it. */
  closeReason: QuestionCloseReason | null;
}

@Injectable()
export class DoctorQuestionsService implements OnModuleInit {
  constructor(
    @InjectModel(DoctorQuestion.name)
    private readonly questions: Model<DoctorQuestion>,
    @InjectModel(DoctorAnswer.name)
    private readonly answers: Model<DoctorAnswer>,
    private readonly doctors: DoctorsService,
    private readonly services: CareServicesService,
    private readonly records: PatientRecords,
    private readonly notifier: PatientNotifier,
    private readonly personalData: PersonalData,
  ) {}

  onModuleInit(): void {
    this.personalData.add({
      name: 'doctorQuestions',
      export: (userId) => this.listForPatient(userId),
      erase: (userId) => this.erase(userId),
      sent: {
        list: async (userId) =>
          (await this.questions.find({ userId })).map((question) => ({
            id: question._id.toString(),
            kind: 'question',
            reference: null,
            patientId: null,
            isOpen: !question.answerId && !question.closedAt,
          })),
        withdraw: async (userId, id) => {
          const question = await this.questions.findOne({ userId, _id: id });
          if (!question) throw new ApiException('not_found');
          await this.eraseOne(question);
        },
      },
    });
  }

  /** Newest review first. Words may be in the question or the answer. */
  async search({ q, specialty }: SearchAnswers): Promise<AnswerResponse[]> {
    const words = normalizeSearchText(q).split(' ').filter(Boolean);
    const found = await this.answers
      .find({
        isPublic: true,
        ...(specialty && { specialty }),
        ...(words.length > 0 && {
          // `normalizeSearchText` leaves letters and digits only.
          $and: words.map((word) => ({ searchText: { $regex: word } })),
        }),
      })
      .sort({ reviewedAt: -1 })
      .limit(50);
    return this.toAnswers(found);
  }

  async getPublic(id: string): Promise<AnswerResponse> {
    const found = await this.answers.find({
      _id: new Types.ObjectId(id),
      isPublic: true,
    });
    const [answer] = await this.toAnswers(found);
    if (!answer) throw new ApiException('not_found');
    return answer;
  }

  /** Sending the same form again keeps the first question. */
  async ask(
    userId: Types.ObjectId,
    { healthConsent: _agreed, ...question }: AskQuestion,
  ): Promise<void> {
    await this.services.requireBookable(service);
    const key = { userId, submissionId: question.submissionId };
    const saved = await this.questions.findOneAndUpdate(
      key,
      { $setOnInsert: { ...question, userId } },
      { upsert: true, returnDocument: 'after' },
    );
    await this.records.recordConsentOnce({
      userId,
      requestId: saved._id,
      purpose: 'health_data',
      textVersion: healthConsentVersions.self,
    });
  }

  async listForPatient(userId: Types.ObjectId): Promise<QuestionResponse[]> {
    return this.toQuestions(
      await this.questions.find({ userId }).sort({ createdAt: -1 }).limit(50),
    );
  }

  /** The team sent it to this doctor, outside the platform. */
  async send(
    actorUserId: Types.ObjectId,
    id: string,
    slug: string,
  ): Promise<void> {
    const { _id: doctorId } = await this.requireVerified(slug);
    const at = new Date();
    const sent = await this.questions.findOneAndUpdate(
      { _id: id, answerId: null, closedAt: null },
      {
        $set: { doctorId, sentAt: at },
        $push: { events: { kind: 'sent', actorUserId, at, doctorId } },
      },
    );
    if (!sent) await this.refuse(id);
  }

  /** Answering again corrects the earlier answer, with a new review date. */
  async answer(
    actorUserId: Types.ObjectId,
    id: string,
    input: AnswerQuestion,
  ): Promise<void> {
    const question = await this.requireOpen(id);
    const { _id: doctorId } = await this.requireVerified(input.doctor);
    const earlier =
      question.answerId && (await this.answers.findById(question.answerId));

    question.answerId ??= new Types.ObjectId();
    await this.answers.updateOne(
      { _id: question.answerId },
      {
        specialty: question.specialty,
        language: question.locale,
        question: input.question,
        answer: input.answer,
        doctorId,
        reviewedAt: new Date(),
        isPublic: input.isPublic,
        searchText: normalizeSearchText(`${input.question} ${input.answer}`),
      },
      { upsert: true },
    );
    question.doctorId = doctorId;
    question.events.push({
      kind: changeOf(earlier?.isPublic, input.isPublic),
      actorUserId,
      at: new Date(),
      doctorId,
    });
    await question.save();
    if (!earlier) await this.tell(question, 'question_answered');
  }

  /** The patient who asked still reads it. */
  async unpublish(actorUserId: Types.ObjectId, id: string): Promise<void> {
    const question = await this.requireOpen(id);
    const hidden = await this.answers.updateOne(
      { _id: question.answerId, isPublic: true },
      { isPublic: false },
    );
    if (hidden.matchedCount === 0) throw new ApiException('request_changed');
    question.events.push({ kind: 'unpublished', actorUserId, at: new Date() });
    await question.save();
  }

  /** Nobody will answer it. The patient reads why, and what to do instead. */
  async close(
    actorUserId: Types.ObjectId,
    id: string,
    closeReason: QuestionCloseReason,
  ): Promise<void> {
    const at = new Date();
    const closed = await this.questions.findOneAndUpdate(
      { _id: id, answerId: null, closedAt: null },
      {
        $set: { closeReason, closedAt: at },
        $push: { events: { kind: 'closed', actorUserId, at } },
      },
      { runValidators: true },
    );
    if (!closed) return this.refuse(id);
    const isUrgent = closeReason === 'urgent';
    await this.tell(closed, isUrgent ? 'question_urgent' : 'closed');
  }

  private async tell(
    { userId, locale }: DoctorQuestion,
    message: 'question_answered' | 'question_urgent' | 'closed',
  ): Promise<void> {
    if (!userId) return;
    await this.notifier.tell(
      { userId, locale, path: '/account/questions' },
      message,
    );
  }

  private async requireVerified(slug: string): Promise<DoctorDocument> {
    const [doctor] = await this.doctors.listDoctors({ slug, verified: true });
    if (!doctor) throw new ApiException('doctor_not_found');
    return doctor;
  }

  private async requireOpen(id: string): Promise<DoctorQuestionDocument> {
    const question = await this.questions.findById(id);
    if (!question) throw new ApiException('not_found');
    if (question.closedAt) throw new ApiException('request_changed');
    return question;
  }

  /** Says whether it is missing, or someone else was faster. */
  private async refuse(id: string): Promise<never> {
    const exists = await this.questions.exists({ _id: id });
    throw new ApiException(exists ? 'request_changed' : 'not_found');
  }

  /**
   * A public answer holds the team's own words, so it stays, with nothing
   * that leads back to the patient. Everything else goes.
   */
  private async erase(userId: Types.ObjectId): Promise<void> {
    for (const question of await this.questions.find({ userId })) {
      await this.eraseOne(question);
    }
  }

  /** An answer that helps others stays, without who asked. */
  private async eraseOne(question: DoctorQuestionDocument): Promise<void> {
    const shared = await this.answers.findOne({
      _id: question.answerId,
      isPublic: true,
    });
    if (shared) {
      question.set({
        userId: undefined,
        submissionId: randomUUID(),
        text: shared.question,
      });
      await question.save();
      return;
    }
    await this.answers.deleteOne({ _id: question.answerId });
    await question.deleteOne();
  }

  async toQuestions(
    rows: DoctorQuestionDocument[],
  ): Promise<QuestionResponse[]> {
    const answers = await this.toAnswers(
      await this.answers.find({
        _id: { $in: rows.flatMap(({ answerId }) => answerId ?? []) },
      }),
    );
    const byId = new Map(answers.map((answer) => [answer.id, answer]));
    return rows.map((row) => ({
      id: row._id.toString(),
      specialty: nameOf(row.specialty),
      text: row.text,
      ageGroup: row.ageGroup,
      language: row.locale,
      askedAt: row.createdAt.toISOString(),
      answer: byId.get(row.answerId?.toString() ?? '') ?? null,
      closeReason: row.closeReason ?? null,
    }));
  }

  async toAnswers(rows: DoctorAnswerDocument[]): Promise<AnswerResponse[]> {
    const doctors = new Map<string, DoctorDocument>(
      (
        await this.doctors.listDoctors({
          _id: { $in: rows.map(({ doctorId }) => doctorId) },
        })
      ).map((doctor) => [doctor._id.toString(), doctor]),
    );
    return rows.map((row) => {
      const doctor = doctors.get(row.doctorId.toString());
      return {
        id: row._id.toString(),
        specialty: nameOf(row.specialty),
        language: row.language,
        question: row.question,
        answer: row.answer,
        doctor: doctor
          ? {
              slug: doctor.slug,
              name: { ar: doctor.nameAr, en: doctor.nameEn },
            }
          : null,
        reviewedAt: row.reviewedAt.toISOString(),
        isPublic: row.isPublic,
      };
    });
  }
}

const nameOf = (slug: SpecialtySlug) => ({
  slug,
  name: specialties[slug].name,
});

function changeOf(
  was: boolean | undefined,
  isPublic: boolean,
): QuestionEventKind {
  if (was === isPublic) return 'edited';
  if (isPublic) return 'published';
  return was ? 'unpublished' : 'kept_private';
}
