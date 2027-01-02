import { dueAtOf, nextStepOf } from './next-step.js';

const statusSince = new Date('2027-01-02T10:00:00Z');
const items = [
  { slug: 'cbc', kind: 'test' as const, nameAr: 'صورة دم', nameEn: 'CBC' },
];

describe('what a request needs next', () => {
  it('starts with the prescription when no test is known', () => {
    expect(nextStepOf({ status: 'submitted', items: [] })).toBe(
      'read_prescription',
    );
    expect(nextStepOf({ status: 'submitted', items })).toBe('send_offers');
  });

  it('waits for the patient when the place offered another time', () => {
    expect(nextStepOf({ status: 'accepted', items })).toBe('call_place');
    expect(nextStepOf({ status: 'accepted', items }, true)).toBe(
      'call_patient',
    );
    expect(nextStepOf({ status: 'cancelled', items })).toBeNull();
  });

  it('gives each step its time, unless the team chose another', () => {
    const late = new Date('2027-01-02T11:30:00Z');
    const deadline = vi.fn(() => late);
    const request = { status: 'submitted' as const, statusSince, items };
    expect(dueAtOf(request, deadline)).toEqual(late);
    expect(deadline).toHaveBeenCalledWith('request', statusSince);
    const dueAt = new Date('2027-01-03T09:00:00Z');
    expect(dueAtOf({ ...request, dueAt }, deadline)).toBe(dueAt);
    expect(dueAtOf({ ...request, status: 'completed' }, deadline)).toBeNull();
  });
});
