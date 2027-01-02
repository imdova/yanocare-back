import { z } from 'zod';

export const patientNameSchema = z.string().trim().min(2).max(80);

/** The person that a request, visit or order is for. */
export const patientSchema = z
  .strictObject({
    relation: z.enum(['self', 'family']),
    name: patientNameSchema,
    /** Asked about a relative. Then the sender agrees as the guardian. */
    isMinor: z.boolean().optional(),
  })
  .refine(
    ({ relation, isMinor }) =>
      relation === 'family' ? isMinor !== undefined : isMinor !== true,
    { path: ['isMinor'] },
  );
