import { z } from 'zod';
import { personNameSchema } from '../auth/auth.schemas.js';
import { userRoles } from '../auth/user.schema.js';
import type { StaffRole } from '../auth/staff-accounts.service.js';
import { providerTypes } from '../providers/provider.schema.js';
import { emailSchema } from '../shared/email.schema.js';
import { mobileSchema } from '../shared/mobile.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import { slugSchema } from '../shared/slug.schema.js';

const name = z.string().trim().min(2).max(120);
const text = z.strictObject({ ar: name, en: name });

export const addBranchSchema = z
  .strictObject({
    /** Give one of the two: a place that is already here, or a new one. */
    providerId: objectIdSchema.optional(),
    provider: z
      .strictObject({
        type: z.enum(providerTypes),
        name: text,
        licenceNumber: z.string().trim().min(2).max(60),
      })
      .optional(),
    branch: z.strictObject({
      name: text,
      area: slugSchema,
      address: text,
      phone: z
        .string()
        .trim()
        .regex(/^\+?\d{5,14}$/),
      latitude: z.number().min(21).max(32),
      longitude: z.number().min(24).max(37),
    }),
  })
  .refine((input) => Boolean(input.providerId) !== Boolean(input.provider), {
    path: ['provider'],
  });
export type AddBranch = z.infer<typeof addBranchSchema>;

export const verifyBranchSchema = z.strictObject({ verified: z.boolean() });
export type VerifyBranch = z.infer<typeof verifyBranchSchema>;

export const staffEmailSchema = z.strictObject({ email: emailSchema });
export type StaffEmail = z.infer<typeof staffEmailSchema>;

const staffRoles = userRoles.filter(
  (role): role is StaffRole => role !== 'patient',
);

export const setStaffSchema = z
  .strictObject({
    email: emailSchema,
    role: z.enum(staffRoles),
    name: personNameSchema.optional(),
    /** For people at a place. They confirm it with a code. */
    mobile: mobileSchema.optional(),
    branchIds: z.array(objectIdSchema).max(20).default([]),
  })
  .refine(
    ({ role, branchIds }) => (role === 'provider') === branchIds.length > 0,
    { path: ['branchIds'] },
  )
  .refine(({ role, mobile }) => (role === 'provider') === Boolean(mobile), {
    path: ['mobile'],
  });
export type SetStaff = z.infer<typeof setStaffSchema>;
