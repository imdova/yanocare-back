import { z } from 'zod';
import { slugSchema } from '../shared/slug.schema.js';
import { catalogueKinds, packageAudiences } from './catalogue-item.schema.js';

const name = z.string().trim().min(2).max(120);

export const saveCatalogueItemSchema = z
  .strictObject({
    /** Used only when the item is new. */
    kind: z.enum(catalogueKinds),
    name: z.strictObject({ ar: name, en: name }),
    /** Other words people use for it. */
    synonyms: z.array(z.string().trim().min(1).max(80)).max(30),
    needsSide: z.boolean(),
    active: z.boolean(),
    /** Only for a check-up package: the tests in it. */
    includes: z.array(slugSchema).max(60).default([]),
    audience: z.enum(packageAudiences).optional(),
  })
  .refine(({ kind, includes }) => includes.length === 0 || kind === 'test', {
    path: ['includes'],
  });
export type SaveCatalogueItem = z.infer<typeof saveCatalogueItemSchema>;
