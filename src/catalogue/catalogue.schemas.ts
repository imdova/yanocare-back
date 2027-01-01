import { z } from 'zod';
import { catalogueKinds } from './catalogue-item.schema.js';

const name = z.string().trim().min(2).max(120);

export const saveCatalogueItemSchema = z.strictObject({
  /** Used only when the item is new. */
  kind: z.enum(catalogueKinds),
  name: z.strictObject({ ar: name, en: name }),
  /** Other words people use for it. */
  synonyms: z.array(z.string().trim().min(1).max(80)).max(30),
  needsSide: z.boolean(),
  active: z.boolean(),
});
export type SaveCatalogueItem = z.infer<typeof saveCatalogueItemSchema>;
