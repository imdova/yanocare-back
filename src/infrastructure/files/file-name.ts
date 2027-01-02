const maxName = 120;

/** Browsers send the name as UTF-8, and the form parser reads it as Latin-1. */
export function readFileName(original: string): string {
  const name = Buffer.from(original, 'latin1').toString('utf8').trim();
  return name.slice(-maxName) || 'file';
}
