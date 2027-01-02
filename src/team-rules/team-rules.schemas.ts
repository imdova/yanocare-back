import { z } from 'zod';
import { workingHoursSchema } from '../doctors/doctors.schemas.js';
import { deadlineKinds, unitOf, type Limits } from './deadlines.js';

export const saveHoursSchema = z.strictObject({
  hours: workingHoursSchema,
  daysOff: z
    .array(
      z.strictObject({
        date: z.iso.date(),
        name: z.string().trim().min(2).max(60),
      }),
    )
    .max(60),
});
export type SaveHours = z.infer<typeof saveHoursSchema>;

/** Quarters of an hour up to two days, or whole days up to two weeks. */
export const saveLimitsSchema = z.strictObject(
  Object.fromEntries(
    deadlineKinds.map((kind) => [
      kind,
      unitOf(kind) === 'hours'
        ? z.number().min(0.25).max(48).multipleOf(0.25)
        : z.int().min(1).max(14),
    ]),
  ) as unknown as Record<keyof Limits, z.ZodType<number>>,
);
export type SaveLimits = z.infer<typeof saveLimitsSchema>;
