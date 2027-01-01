/** Makes Arabic and English text comparable: no diacritics, one form per letter. */
export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Lower is better. Null means the term does not match every typed word. */
export function matchRank(terms: string[], query: string): number | null {
  const words = query.split(' ');
  const ranks = terms.flatMap((term) => {
    if (term === query) return [0];
    if (term.startsWith(query)) return [1];
    if (words.every((word) => term.includes(word))) return [2];
    return [];
  });
  return ranks.length > 0 ? Math.min(...ranks) : null;
}
