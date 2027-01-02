import { z } from 'zod';
import { personNameSchema } from '../auth/auth.schemas.js';
import { placeRoles } from '../auth/staff-roles.js';
import { emailSchema } from '../shared/email.schema.js';
import { mobileSchema } from '../shared/mobile.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';

export const staffEmailSchema = z.strictObject({ email: emailSchema });
export type StaffEmail = z.infer<typeof staffEmailSchema>;

/** People at a place. Our own team has `/admin/team`. */
export const setStaffSchema = z.strictObject({
  email: emailSchema,
  role: z.enum(placeRoles),
  name: personNameSchema.optional(),
  /** They confirm it with a code. */
  mobile: mobileSchema,
  branchIds: z.array(objectIdSchema).min(1).max(20),
});
export type SetStaff = z.infer<typeof setStaffSchema>;
