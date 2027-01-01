import { Types } from 'mongoose';
import { appointmentSteps, bookingSteps } from './visit-steps.js';

const actorUserId = new Types.ObjectId();
const at = new Date('2027-01-01T10:00:00Z');
const event = (reason?: string) => ({ reason, at, actorUserId });
const booking = {
  code: '482175-A',
  createdAt: at,
  userId: actorUserId,
};

describe('the steps of one visit', () => {
  it('reads only the steps of this booking', () => {
    const steps = bookingSteps({ ...booking, status: 'confirmed' }, [
      event('482175-A: another time offered'),
      event('482175-B confirmed'),
      event('482175-A: patient accepted the new time'),
      event('482175-A arrived'),
      event(),
      event('patient cancelled'),
    ]);
    expect(steps.map(({ kind }) => kind)).toEqual([
      'booked',
      'proposed',
      'accepted_time',
      'arrived',
    ]);
  });

  it('keeps why a place declined, and that the patient cancelled', () => {
    expect(
      bookingSteps({ ...booking, status: 'declined' }, [
        event('482175-A declined: الميعاد مشغول'),
      ])[1],
    ).toMatchObject({ kind: 'declined', note: 'الميعاد مشغول' });
    expect(
      bookingSteps({ ...booking, status: 'cancelled' }, [
        event('patient cancelled'),
      ])[1].kind,
    ).toBe('cancelled');
  });

  it('reads the events of an appointment', () => {
    const steps = appointmentSteps([
      { to: 'awaiting', at, actorUserId },
      { to: 'awaiting', at, actorUserId, reason: 'another time offered' },
      { to: 'confirmed', at, actorUserId },
      { to: 'confirmed', at, actorUserId, reason: 'arrived' },
      { to: 'declined', at, actorUserId, reason: 'الدكتور مش موجود' },
    ]);
    expect(steps.map(({ kind }) => kind)).toEqual([
      'booked',
      'proposed',
      'confirmed',
      'arrived',
      'declined',
    ]);
    expect(steps[4].note).toBe('الدكتور مش موجود');
  });
});
