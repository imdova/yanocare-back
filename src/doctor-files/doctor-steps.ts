import type { Doctor } from '../doctors/doctor.schema.js';
import { hasValidLicence } from '../doctors/doctors.service.js';
import type { Practice } from '../doctors/practice.schema.js';

export type DoctorStepKey = 'licence' | 'clinic' | 'hours';

export interface DoctorStep {
  key: DoctorStepKey;
  done: boolean;
}

/** What a doctor needs before patients can book. Clinics they left do not count. */
export function doctorSteps(
  doctor: Doctor,
  practices: Pick<Practice, 'active' | 'hours'>[],
  today?: string,
): DoctorStep[] {
  const working = practices.filter(({ active }) => active);
  return [
    { key: 'licence', done: hasValidLicence(doctor, today) },
    { key: 'clinic', done: working.length > 0 },
    {
      key: 'hours',
      done:
        working.length > 0 && working.every(({ hours }) => hours.length > 0),
    },
  ];
}
