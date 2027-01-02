import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { isDuplicateKey } from '../infrastructure/database/is-duplicate-key.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { Visit } from '../visits/visit.schema.js';
import { answersFor } from './ask-safety.js';
import type { SafetyAnswers } from './safety-answers.schema.js';
import {
  safetyGroups,
  SafetyQuestionSet,
  type SafetyGroup,
  type SafetyQuestion,
  type SafetyQuestionSetDocument,
} from './safety-question-set.schema.js';
import type {
  ApproveDraft,
  SafetyReplies,
  SaveDraft,
} from './safety-questions.schemas.js';

interface VersionResponse {
  version: number;
  savedAt: string;
  questions: { id: string; group: SafetyGroup; text: LocalizedText }[];
}

export interface SafetyQuestionsResponse {
  /** Waits for a radiologist. Patients do not see it. */
  draft: VersionResponse | null;
  /** What patients answer today. */
  approved:
    | (VersionResponse & {
        approval: {
          doctorName: string;
          licenceNumber: string;
          approvedOn: string;
        };
      })
    | null;
}

/** The questions before an MRI, a CT or contrast, and who approved them. */
@Injectable()
export class SafetyQuestionsService {
  constructor(
    @InjectModel(SafetyQuestionSet.name)
    private readonly sets: Model<SafetyQuestionSet>,
  ) {}

  async get(): Promise<SafetyQuestionsResponse> {
    const [draft, approved] = await Promise.all([
      this.draft(),
      this.approved(),
    ]);
    return {
      draft: draft && toVersion(draft),
      approved: approved && {
        ...toVersion(approved),
        approval: {
          doctorName: approved.approval!.doctorName,
          licenceNumber: approved.approval!.licenceNumber,
          approvedOn: approved.approval!.approvedOn,
        },
      },
    };
  }

  /** The newest approved version. Without one, nothing is asked. */
  approved(): Promise<SafetyQuestionSetDocument | null> {
    return this.sets
      .findOne({ approval: { $exists: true } })
      .sort({ version: -1 })
      .exec();
  }

  /** The approved version keeps working until the draft is approved. */
  async saveDraft({ questions }: SaveDraft): Promise<void> {
    const rows: SafetyQuestion[] = questions.map(({ id, group, text }) => ({
      id,
      group,
      textAr: text.ar,
      textEn: text.en,
    }));
    const { matchedCount } = await this.sets.updateOne(
      { approval: { $exists: false } },
      { questions: rows },
    );
    if (matchedCount > 0) return;
    const approved = await this.approved();
    try {
      await this.sets.create({
        version: (approved?.version ?? 0) + 1,
        questions: rows,
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw new ApiException('safety_draft_changed');
      throw error;
    }
  }

  async discardDraft(): Promise<void> {
    await this.sets.deleteOne({ approval: { $exists: false } });
  }

  async approve(
    adminId: Types.ObjectId,
    { doctorName, licenceNumber, approvedOn, draftSavedAt }: ApproveDraft,
  ): Promise<number> {
    const draft = await this.draft();
    if (draft?.updatedAt.toISOString() !== draftSavedAt) {
      throw new ApiException('safety_draft_changed');
    }
    const isCovered = safetyGroups.every((group) =>
      draft.questions.some((question) => question.group === group),
    );
    if (!isCovered) throw new ApiException('safety_group_empty');
    const { matchedCount } = await this.sets.updateOne(
      {
        _id: draft._id,
        approval: { $exists: false },
        updatedAt: draft.updatedAt,
      },
      {
        approval: {
          doctorName,
          licenceNumber,
          approvedOn,
          savedByUserId: adminId,
        },
      },
      { runValidators: true },
    );
    if (matchedCount === 0) throw new ApiException('safety_draft_changed');
    return draft.version;
  }

  /** What each visit of an offer keeps. Fails while an answer is missing. */
  async readAnswers(
    visits: Visit[],
    given?: SafetyReplies,
  ): Promise<(SafetyAnswers | undefined)[]> {
    const set = await this.approved();
    if (!set) return visits.map(() => undefined);
    const replies = new Map(
      given?.version === set.version
        ? given.replies.map(({ id, reply }) => [id, reply])
        : [],
    );
    return visits.map((visit) => {
      const answers = answersFor(visit, visits, set, replies);
      if (answers === 'missing') {
        throw new ApiException('safety_answers_needed');
      }
      return answers ?? undefined;
    });
  }

  private draft(): Promise<SafetyQuestionSetDocument | null> {
    return this.sets.findOne({ approval: { $exists: false } }).exec();
  }
}

function toVersion({
  version,
  updatedAt,
  questions,
}: SafetyQuestionSetDocument): VersionResponse {
  return {
    version,
    savedAt: updatedAt.toISOString(),
    questions: questions.map(({ id, group, textAr, textEn }) => ({
      id,
      group,
      text: { ar: textAr, en: textEn },
    })),
  };
}
