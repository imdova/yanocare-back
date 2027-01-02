import { Types } from 'mongoose';
import type { Doctor } from '../doctors/doctor.schema.js';
import { doctorSteps } from './doctor-steps.js';

const today = '2027-01-02';
const doctor = {
  slug: 'sara',
  nameAr: 'سارة',
  nameEn: 'Sara',
  specialty: 'internal',
  rank: 'consultant',
  gender: 'female',
  aboutAr: '',
  aboutEn: '',
  languages: ['ar'],
  licenceNumber: '555',
  licenceEndsOn: today,
  licencePaper: {
    _id: new Types.ObjectId(),
    fileKey: 'x',
    type: 'application/pdf',
    size: 1,
    name: 'licence.pdf',
    addedAt: new Date(),
  },
  verified: false,
} satisfies Doctor;
const working = {
  active: true,
  hours: [{ day: 0, from: '10:00', to: '14:00' }],
};
const missing = (...args: Parameters<typeof doctorSteps>) =>
  doctorSteps(...args)
    .filter(({ done }) => !done)
    .map(({ key }) => key);

describe('what a doctor still needs', () => {
  it('needs nothing more on the last day of the licence', () => {
    expect(missing(doctor, [working], today)).toEqual([]);
  });

  it('asks for a licence that is there and has not ended', () => {
    for (const change of [
      { licenceEndsOn: '2027-01-01' },
      { licenceEndsOn: undefined },
      { licencePaper: undefined },
    ]) {
      expect(missing({ ...doctor, ...change }, [working], today)).toEqual([
        'licence',
      ]);
    }
  });

  it('counts only clinics where the doctor still works', () => {
    const left = { ...working, active: false };
    expect(missing(doctor, [left], today)).toEqual(['clinic', 'hours']);
    const noHours = { active: true, hours: [] };
    expect(missing(doctor, [working, noHours], today)).toEqual(['hours']);
    expect(
      missing(doctor, [working, { ...noHours, active: false }]),
    ).not.toContain('hours');
  });
});
