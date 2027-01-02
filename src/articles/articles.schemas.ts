import { z } from 'zod';
import { specialtySlugs } from '../doctors/specialties.js';
import { cairoDate } from '../shared/cairo-date.js';
import { slugSchema } from '../shared/slug.schema.js';

const short = (max: number) => z.string().trim().max(max);

const textSchema = z.strictObject({
  title: short(140),
  summary: short(300),
  sections: z
    .array(
      z.strictObject({ heading: short(140).min(2), text: short(6000).min(2) }),
    )
    .max(30),
});

/** A draft may be saved half done. Publishing checks what is missing. */
export const saveArticleSchema = z.strictObject({
  specialty: z.enum(specialtySlugs),
  ar: textSchema.extend({ title: short(140).min(3) }),
  en: textSchema.nullable(),
  writerName: short(100),
  writerJob: short(100),
  sources: z
    .array(
      z.strictObject({
        title: short(200).min(2),
        url: z
          .url({ protocol: /^https?$/ })
          .max(500)
          .nullable(),
      }),
    )
    .max(30),
  items: z.array(slugSchema).max(8),
});
export type SaveArticle = z.infer<typeof saveArticleSchema>;

export const addArticleSchema = z.strictObject({
  slug: slugSchema,
  article: saveArticleSchema,
});
export type AddArticle = z.infer<typeof addArticleSchema>;

export const publishArticleSchema = z.strictObject({
  /** One of our verified doctors. */
  reviewer: slugSchema,
  reviewedOn: z.iso.date().refine((date) => date <= cairoDate(new Date())),
  /** The doctor read this text and agreed to it. */
  approved: z.literal(true),
  /** The draft as it was on the screen, so nobody publishes another text. */
  savedAt: z.iso.datetime(),
});
export type PublishArticle = z.infer<typeof publishArticleSchema>;
