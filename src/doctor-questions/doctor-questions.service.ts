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
} from './doctor-question.schema.js';
import type {
  AnswerQuestion,
  AskQuestion,
  QuestionList,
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
      // A public answer holds the team's own words, and no link to the patient.
      erase: async (userId) => {
        await this.questions.deleteMany({ userId });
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

  /** For staff. Nothing here says who asked. */
  async listForStaff(list: QuestionList): Promise<QuestionResponse[]> {
    const isWaiting = list === 'waiting';
    return this.toQuestions(
      await this.questions
        .find({ answerId: { $exists: !isWaiting } })
        .sort({ createdAt: isWaiting ? 1 : -1 })
        .limit(100),
    );
  }

  /** Answering again corrects the earlier answer, with a new review date. */
  async answer(id: string, input: AnswerQuestion): Promise<void> {
    const question = await this.questions.findById(id);
    if (!question) throw new ApiException('not_found');
    const [doctor] = await this.doctors.listDoctors({
      slug: input.doctor,
      verified: true,
    });
    if (!doctor) throw new ApiException('doctor_not_found');

    const isFirst = !question.answerId;
    question.answerId ??= new Types.ObjectId();
    await this.answers.updateOne(
      { _id: question.answerId },
      {
        specialty: question.specialty,
        language: question.locale,
        question: input.question,
        answer: input.answer,
        doctorId: doctor._id,
        reviewedAt: new Date(),
        isPublic: input.isPublic,
        searchText: normalizeSearchText(`${input.question} ${input.answer}`),
      },
      { upsert: true },
    );
    await question.save();
    if (isFirst) {
      await this.notifier.tell(
        {
          userId: question.userId,
          locale: question.locale,
          path: '/account/questions',
        },
        'question_answered',
      );
    }
  }

  private async toQuestions(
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
    }));
  }

  private async toAnswers(
    rows: DoctorAnswerDocument[],
  ): Promise<AnswerResponse[]> {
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
