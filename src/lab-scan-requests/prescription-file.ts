import { ApiException } from '../infrastructure/http/api-error.js';

export const maxPrescriptionFiles = 5;
export const maxPrescriptionBytes = 10 * 1024 * 1024;

const heicBrands = ['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'];

/** Reads the type from the file's first bytes, because names and headers can lie. */
export function detectPrescriptionType(content: Buffer): string | null {
  if (content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'image/jpeg';
  }
  if (content.subarray(0, 8).toString('latin1') === '\x89PNG\r\n\x1a\n') {
    return 'image/png';
  }
  if (content.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'application/pdf';
  }
  const isHeic =
    content.subarray(4, 8).toString('latin1') === 'ftyp' &&
    heicBrands.includes(content.subarray(8, 12).toString('latin1'));
  return isHeic ? 'image/heic' : null;
}

export interface PrescriptionFile {
  content: Buffer;
  type: string;
}

export function readPrescriptionFiles(contents: Buffer[]): PrescriptionFile[] {
  return contents.map((content) => {
    const type = detectPrescriptionType(content);
    if (!type) throw new ApiException('file_invalid');
    return { content, type };
  });
}
