import { z } from 'zod';
import { genders } from '../doctors/doctor.schema.js';
import { specialtySlugs, visitTypes } from '../doctors/specialties.js';
import { isBookableDate } from '../shared/cairo-date.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';

export const appointmentCodeSchema = z.string().regex(/^\d{6}-D$/);

const bookableDate = z.iso.date().refine((date) => isBookableDate(date));

export const searchDoctorsSchema = z.object({
  service: z
    .enum(['doctor-visit', 'dental-skin-beauty', 'veterinary'])
    .default('doctor-visit'),
  type: z.enum(visitTypes).default('clinic'),
  q: z.string().trim().max(80).optional(),
  specialty: z.enum(specialtySlugs).optional(),
  area: slugSchema.optional(),
  date: bookableDate.optional(),
  gender: z.enum(genders).optional(),
  /** Whole piastres. */
  maxFee: z.coerce.number().int().positive().optional(),
  insurer: z.string().trim().max(60).optional(),
  sort: z.enum(['earliest', 'nearest', 'cheapest']).default('earliest'),
});
export type SearchDoctors = z.infer<typeof searchDoctorsSchema>;

export const slotsQuerySchema = z.object({
  from: bookableDate.optional(),
  days: z.coerce.number().int().min(1).max(14).default(7),
});
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const createAppointmentSchema = z
  .strictObject({
    submissionId: z.uuid(),
    practiceId: objectIdSchema,
    type: z.enum(visitTypes),
    slotAt: z.iso.datetime({ offset: true }),
    /** The price the patient saw. A new price must be seen first. */
    fee: z.int().min(1),
    /** Needed for a home visit. */
    area: slugSchema.optional(),
    homeAddress: z.string().trim().min(10).max(300).optional(),
    reason: z.string().trim().max(300).optional(),
    patient: z.strictObject({
      relation: z.enum(['self', 'family']),
      name: z.string().trim().min(2).max(80),
    }),
    locale: z.enum(['ar', 'en']).default('ar'),
    healthConsent: z.literal(true),
    termsConsent: z.literal(true),
  })
  .refine(({ type, homeAddress }) => type !== 'home' || homeAddress, {
    path: ['homeAddress'],
  })
  .refine(({ type, area }) => type !== 'home' || area, { path: ['area'] });
export type CreateAppointment = z.infer<typeof createAppointmentSchema>;

export const moveSchema = z.strictObject({
  slotAt: z.iso.datetime({ offset: true }),
});
export type Move = z.infer<typeof moveSchema>;

export const clinicTabs = ['new', 'today', 'upcoming', 'done'] as const;
export const clinicTabSchema = z.enum(clinicTabs).default('new');
export type ClinicTab = (typeof clinicTabs)[number];
