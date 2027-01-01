import { z } from 'zod';
import { normalizeEgyptianMobile } from '../shared/egyptian-mobile.js';

const arabicDigits = '٠١٢٣٤٥٦٧٨٩';

/** A number such as YC-482175, 482175 or 482175-A, or an Egyptian mobile. */
export const searchTextSchema = z
  .strictObject({ text: z.string().max(40) })
  .transform(({ text }, context) => {
    const mobile = normalizeEgyptianMobile(text);
    if (mobile) return { mobile };
    const latin = text
      .trim()
      .replace(/[٠-٩]/g, (digit) => String(arabicDigits.indexOf(digit)));
    const digits = /^(?:y[a-z][-\s]?)?(\d{6})(?:-[a-z])?$/i.exec(latin)?.[1];
    if (digits) return { digits };
    context.addIssue({
      code: 'custom',
      message: 'Not a number we use',
      path: ['text'],
    });
    return z.NEVER;
  });
export type SearchText = { mobile?: string; digits?: string };
