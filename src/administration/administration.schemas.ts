import { z } from 'zod';
import { personNameSchema } from '../auth/auth.schemas.js';
import { userRoles } from '../auth/user.schema.js';
import type { StaffRole } from '../auth/staff-accounts.service.js';
import { emailSchema } from '../shared/email.schema.js';
import { mobileSchema } from '../shared/mobile.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';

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
