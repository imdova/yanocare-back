import { z } from 'zod';
import { mobileSchema } from '../shared/mobile.schema.js';

export const sendCodeSchema = z.strictObject({ mobile: mobileSchema });
export type SendCode = z.infer<typeof sendCodeSchema>;

export const verifyCodeSchema = z.strictObject({
  mobile: mobileSchema,
  code: z.string().regex(/^\d{6}$/),
});
export type VerifyCode = z.infer<typeof verifyCodeSchema>;
