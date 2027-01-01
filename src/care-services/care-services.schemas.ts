import { z } from 'zod';

export const slugSchema = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const areaQuerySchema = z.object({ area: slugSchema.optional() });
export type AreaQuery = z.infer<typeof areaQuerySchema>;
