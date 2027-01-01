import { Types } from 'mongoose';
import { requestSteps } from './request-steps.js';

const requestId = new Types.ObjectId();
const actorUserId = new Types.ObjectId();
const at = (minute: number) => new Date(Date.UTC(2027, 0, 2, 10, minute));
const base = (minute: number) => ({ requestId, actorUserId, at: at(minute) });

describe('the history of a request', () => {
  it('puts what the patient, the team and the places did in one order', () => {
    const steps = requestSteps({
      events: [
        { ...base(0), to: 'submitted' },
        { ...base(6), from: 'submitted', to: 'needs_answer' },
        { ...base(9), from: 'needs_answer', to: 'in_review' },
        { ...base(20), from: 'in_review', to: 'quoted', reason: 'offers v1' },
        { ...base(30), from: 'quoted', to: 'accepted' },
        {
          ...base(40),
          from: 'accepted',
          to: 'in_review',
          reason: '482175-A declined: مشغول',
        },
        {
          ...base(50),
          from: 'in_review',
          to: 'cancelled',
          reason: 'team closed',
        },
      ],
      questions: [
        {
          questionAr: 'ده فيتامين د؟',
          askedAt: at(6),
          answer: 'yes',
          answeredAt: at(9),
        },
      ],
      team: [
        { ...base(2), kind: 'taken' },
        { ...base(4), kind: 'note', text: 'كلمته' },
        { ...base(50), kind: 'closed', closeReason: 'duplicate' },
      ],
      views: [],
    });
    expect(steps.map(({ kind, note }) => [kind, note])).toEqual([
      ['sent', null],
      ['taken', null],
      ['asked', 'ده فيتامين د؟'],
      ['answered', 'yes'],
      ['offers_sent', null],
      ['offer_chosen', null],
      ['visit_declined', 'مشغول'],
      ['closed', 'duplicate'],
    ]);
  });

  it('counts several pages opened together as one visit', () => {
    const view = (minute: number) => ({
      actorUserId,
      at: at(minute),
      action: 'prescription_viewed' as const,
      entity: 'x',
    });
    const steps = requestSteps({
      events: [],
      questions: [],
      team: [],
      views: [view(40), view(1), view(0), view(5)],
    });
    expect(steps.map((step) => step.at)).toEqual([at(0), at(40)]);
  });
});
