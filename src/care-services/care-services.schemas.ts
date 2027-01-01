import { z } from 'zod';
import { slugSchema } from '../shared/slug.schema.js';

export const areaQuerySchema = z.object({ area: slugSchema.optional() });
export type AreaQuery = z.infer<typeof areaQuerySchema>;
