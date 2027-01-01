import { z } from 'zod';
import { mobileSchema } from '../shared/mobile.schema.js';

export const sendCodeSchema = z.strictObject({ mobile: mobileSchema });
export type SendCode = z.infer<typeof sendCodeSchema>;

/** Length protects more than symbols do, so a phrase is fine. */
export const passwordSchema = z.strictObject({
  password: z.string().min(10).max(200),
});
export type Password = z.infer<typeof passwordSchema>;

export const verifyCodeSchema = z.strictObject({
  mobile: mobileSchema,
  code: z.string().regex(/^\d{6}$/),
});
export type VerifyCode = z.infer<typeof verifyCodeSchema>;
