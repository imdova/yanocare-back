import { Types } from 'mongoose';
import { answeredAfter, summarisePlace } from './place-facts.js';

const minute = 60_000;

describe('answeredAfter', () => {
  const patient = new Types.ObjectId();
  const place = new Types.ObjectId();
  const at = (minutes: number) => new Date(minutes * minute);

  it('takes the first step of the place, not of the patient', () => {
    expect(
      answeredAfter(at(0), patient, [
        { actorUserId: patient, at: at(5) },
        { actorUserId: place, at: at(90) },
        { actorUserId: place, at: at(40) },
      ]),
    ).toBe(40 * minute);
  });
  it('has none while the place did not answer', () => {
    const steps = [{ actorUserId: patient, at: at(5) }];
    expect(answeredAfter(at(0), patient, steps)).toBeUndefined();
  });
});

describe('summarisePlace', () => {
  it('counts answers, absences and prices', () => {
    expect(
      summarisePlace([
        { status: 'awaiting' },
        { status: 'declined', answeredAfter: 30 * minute },
        {
          status: 'completed',
          answeredAfter: 10 * minute,
          priceMatched: false,
        },
        { status: 'no_show', answeredAfter: 90 * minute },
      ]),
    ).toEqual({
      asked: 4,
      agreed: 2,
      declined: 1,
      waiting: 1,
      completed: 1,
      absent: 1,
      priceAnswers: 1,
      priceDiffered: 1,
      typicalMinutes: 30,
    });
  });
});
