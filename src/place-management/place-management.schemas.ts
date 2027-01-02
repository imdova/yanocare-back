import { z } from 'zod';
import { personNameSchema } from '../auth/auth.schemas.js';
import { emailSchema } from '../shared/email.schema.js';
import { mobileSchema } from '../shared/mobile.schema.js';
import { objectIdSchema } from '../shared/object-id.schema.js';

export const addPersonSchema = z.strictObject({
  name: personNameSchema,
  email: emailSchema,
  mobile: mobileSchema,
  branchId: objectIdSchema,
});
export type AddPerson = z.infer<typeof addPersonSchema>;
