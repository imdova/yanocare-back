import { Types } from 'mongoose';
import { orderSteps } from './order-steps.js';

const patient = new Types.ObjectId();
const team = new Types.ObjectId();
const at = (minute: number) => new Date(Date.UTC(2027, 0, 2, 10, minute));

it('tells the story of an order in the order it happened', () => {
  const steps = orderSteps(
    {
      userId: patient,
      events: [
        { to: 'submitted', actorUserId: patient, at: at(0) },
        {
          to: 'cancelled',
          actorUserId: team,
          at: at(9),
          reason: 'other',
          text: 'غيّر رأيه',
        },
      ],
      return: undefined,
    },
    [5, 3, 4].map((minute) => ({
      actorUserId: team,
      action: 'order_file_viewed' as const,
      entity: 'YM-100000',
      at: at(minute),
    })),
  );
  expect(steps).toMatchObject([
    { kind: 'submitted', note: null },
    { kind: 'photos_viewed', at: at(3) },
    { kind: 'cancelled', note: 'غيّر رأيه' },
  ]);
});

it('adds a return and its answer', () => {
  const steps = orderSteps(
    {
      userId: patient,
      events: [{ to: 'delivered', actorUserId: team, at: at(0) }],
      return: {
        items: ['قطرة'],
        reason: 'مفتوحة',
        askedAt: at(1),
        answer: 'هنبدلها',
        answeredAt: at(2),
        answeredBy: team,
      },
    },
    [],
  );
  expect(steps.map(({ kind, note }) => [kind, note])).toEqual([
    ['delivered', null],
    ['return_asked', 'مفتوحة'],
    ['return_answered', 'هنبدلها'],
  ]);
});
