import { z } from 'zod';
import { normalizeEgyptianMobile } from './egyptian-mobile.js';

/** Accepts any usual way of writing an Egyptian mobile and returns +201XXXXXXXXX. */
export const mobileSchema = z
  .string()
  .max(25)
  .transform((value, context) => {
    const mobile = normalizeEgyptianMobile(value);
    if (mobile) return mobile;
    context.addIssue({ code: 'custom', message: 'Invalid mobile number' });
    return z.NEVER;
  });
