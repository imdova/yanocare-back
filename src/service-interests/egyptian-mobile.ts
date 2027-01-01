const arabicDigits = '٠١٢٣٤٥٦٧٨٩';

/**
 * Turns any usual way of writing an Egyptian mobile number into +201XXXXXXXXX.
 * Returns null when it is not one.
 */
export function normalizeEgyptianMobile(input: string): string | null {
  const digits = input
    .replace(/[٠-٩]/g, (digit) => String(arabicDigits.indexOf(digit)))
    .replace(/[\s()+-]/g, '')
    .replace(/^00/, '');
  const match = /^(?:20|0)?(1[0125]\d{8})$/.exec(digits);
  return match ? `+20${match[1]}` : null;
}
