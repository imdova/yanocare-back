import { z } from 'zod';
import { paperKinds, providerTypes } from '../providers/provider.schema.js';
import { emailSchema } from '../shared/email.schema.js';
import { mobileSchema } from '../shared/mobile.schema.js';
import { slugSchema } from '../shared/slug.schema.js';

const name = z.string().trim().min(2).max(120);
const text = z.strictObject({ ar: name, en: name });
const licenceNumber = z.string().trim().min(2).max(60);

export const addPlaceSchema = z.strictObject({
  type: z.enum(providerTypes),
  name: text,
  licenceNumber,
});
export type AddPlace = z.infer<typeof addPlaceSchema>;

/** One section of the file at a time. Null empties a field. */
export const changePlaceSchema = z
  .strictObject({
    name: text,
    legalName: name.nullable(),
    licenceNumber,
    licenceEndsOn: z.iso.date(),
    taxNumber: z
      .string()
      .transform((value) => value.replace(/[\s-]/g, ''))
      .pipe(z.string().regex(/^\d{9}$/)),
    commercialRegister: z.string().trim().min(2).max(40).nullable(),
    contact: z.strictObject({
      name,
      job: z.string().trim().max(80).default(''),
      mobile: mobileSchema,
      email: emailSchema.optional(),
    }),
    contractFrom: z.iso.date(),
    contractTo: z.iso.date().nullable(),
  })
  .partial()
  .refine(
    ({ contractFrom, contractTo }) =>
      !contractFrom || !contractTo || contractFrom < contractTo,
    { path: ['contractTo'] },
  );
export type ChangePlace = z.infer<typeof changePlaceSchema>;

export const branchDetailsSchema = z.strictObject({
  name: text,
  area: slugSchema,
  address: text,
  phone: z
    .string()
    .trim()
    .regex(/^\+?\d{5,14}$/),
  latitude: z.number().min(21).max(32),
  longitude: z.number().min(24).max(37),
});
export type BranchInput = z.infer<typeof branchDetailsSchema>;

export const verifyBranchSchema = z.strictObject({ verified: z.boolean() });
export type VerifyBranch = z.infer<typeof verifyBranchSchema>;

export const paperKindSchema = z.enum(paperKinds);
