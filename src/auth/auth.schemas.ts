import { z } from 'zod';
import { emailSchema } from '../shared/email.schema.js';
import { mobileSchema } from '../shared/mobile.schema.js';

const code = z.string().regex(/^\d{6}$/);

export const sendCodeSchema = z.strictObject({ mobile: mobileSchema });
export type SendCode = z.infer<typeof sendCodeSchema>;

export const verifyCodeSchema = z.strictObject({ mobile: mobileSchema, code });
export type VerifyCode = z.infer<typeof verifyCodeSchema>;

export const staffSignInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(200),
  /** From the email, on a new device. */
  code: code.optional(),
});
export type StaffSignIn = z.infer<typeof staffSignInSchema>;

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });
export type ForgotPassword = z.infer<typeof forgotPasswordSchema>;

export const inviteSchema = z.strictObject({
  token: z.string().min(20).max(100),
});
export type Invite = z.infer<typeof inviteSchema>;

export const acceptInviteSchema = inviteSchema.extend({
  /** Length protects more than symbols do, so a phrase is fine. */
  password: z.string().min(10).max(200),
  code: code.optional(),
});
export type AcceptInvite = z.infer<typeof acceptInviteSchema>;

export const personNameSchema = z.string().trim().min(2).max(60);
export const staffNameSchema = z.strictObject({ name: personNameSchema });
export type StaffName = z.infer<typeof staffNameSchema>;
