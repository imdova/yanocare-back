import { z } from 'zod';

export const patientNameSchema = z.string().trim().min(2).max(80);

/** The person that a request, visit or order is for. */
export const patientSchema = z.strictObject({
  relation: z.enum(['self', 'family']),
  name: patientNameSchema,
});
