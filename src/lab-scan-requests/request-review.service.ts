import { Injectable } from '@nestjs/common';
import type { Types } from 'mongoose';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { ClarificationAnswer } from './clarification.schema.js';
import type { LabScanRequestDocument } from './lab-scan-request.schema.js';
import type { ItemChoice } from './lab-scan-requests.schemas.js';
import { RequestWorkflow, requireStatus } from './request-workflow.js';
import { RequestedItemsService } from './requested-items.service.js';

/** Reading the prescription, and asking the patient when a line is unclear. */
@Injectable()
export class RequestReviewService {
  constructor(
    private readonly workflow: RequestWorkflow,
    private readonly items: RequestedItemsService,
  ) {}

  async setItems(
    actorUserId: Types.ObjectId,
    reference: string,
    chosen: ItemChoice[],
  ): Promise<void> {
    const items = await this.items.read(chosen);
    await this.workflow.change({ reference }, async (change) => {
      requireStatus(change.request, 'submitted', 'in_review');
      change.request.items = items;
      await this.workflow.moveTo(
        change,
        'in_review',
        actorUserId,
        'items checked',
      );
    });
  }

  ask(
    actorUserId: Types.ObjectId,
    reference: string,
    question: { ar: string; en?: string },
  ): Promise<LabScanRequestDocument> {
    return this.workflow.change({ reference }, async (change) => {
      requireStatus(change.request, 'submitted', 'in_review');
      change.request.clarifications.push({
        questionAr: question.ar,
        questionEn: question.en,
        askedAt: new Date(),
      });
      await this.workflow.moveTo(change, 'needs_answer', actorUserId);
      return change.request;
    });
  }

  async answer(
    userId: Types.ObjectId,
    reference: string,
    answer: ClarificationAnswer,
  ): Promise<void> {
    await this.workflow.change({ userId, reference }, async (change) => {
      requireStatus(change.request, 'needs_answer');
      const open = change.request.clarifications.at(-1);
      if (!open) throw new ApiException('request_changed');
      open.answer = answer;
      open.answeredAt = new Date();
      await this.workflow.moveTo(change, 'in_review', userId);
    });
  }
}
