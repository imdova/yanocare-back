import { z } from 'zod';
import { insurersSchema } from '../insurers/insurer-names.js';
import { slugSchema } from '../shared/slug.schema.js';
import { doctorRanks, genders } from './doctor.schema.js';
import { specialtySlugs } from './specialties.js';

const name = z.string().trim().min(2).max(120);
const about = z.string().trim().max(600).default('');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const fee = z.int().min(1).max(100_000_000).optional();

export const saveDoctorSchema = z.strictObject({
  name: z.strictObject({ ar: name, en: name }),
  specialty: z.enum(specialtySlugs),
  rank: z.enum(doctorRanks),
  gender: z.enum(genders),
  about: z.strictObject({ ar: about, en: about }),
  languages: z.array(z.enum(['ar', 'en', 'fr', 'de', 'it'])).min(1),
  licenceNumber: z.string().trim().min(2).max(60),
  /** Left out, it stays as it is. */
  licenceEndsOn: z.iso.date().optional(),
});
export type SaveDoctor = z.infer<typeof saveDoctorSchema>;

/** The stretches of work in a week, by the clock in Cairo. */
export const workingHoursSchema = z
  .array(
    z
      .strictObject({
        day: z.int().min(0).max(6),
        from: clock,
        to: clock,
      })
      .refine(({ from, to }) => from < to, { path: ['to'] }),
  )
  .max(21);

/** What the clinic itself may change. */
export const saveScheduleSchema = z
  .strictObject({
    fees: z.strictObject({ clinic: fee, call: fee, home: fee }),
    followUpDays: z.int().min(0).max(90),
    insurers: insurersSchema,
    hours: workingHoursSchema,
    minutesPerVisit: z.int().min(5).max(120),
    daysOff: z.array(z.iso.date()).max(120),
    homeAreas: z.array(slugSchema).max(60),
  })
  .refine(({ fees }) => fees.clinic || fees.call || fees.home, {
    path: ['fees'],
  })
  .refine(({ fees, homeAreas }) => !fees.home || homeAreas.length > 0, {
    path: ['homeAreas'],
  });
export type SaveSchedule = z.infer<typeof saveScheduleSchema>;
