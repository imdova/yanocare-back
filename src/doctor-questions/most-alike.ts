/** Shorter words, such as "in" and "what", say nothing about the subject. */
const shortest = 4;

/** The texts that share the most words with this one, both made comparable. */
export function mostAlike<T extends { searchText: string }>(
  text: string,
  others: T[],
  limit: number,
): T[] {
  const words = [...new Set(text.split(' '))].filter(
    (word) => word.length >= shortest,
  );
  return others
    .map((other) => ({
      other,
      shared: words.filter((word) => other.searchText.includes(word)).length,
    }))
    .filter(({ shared }) => shared > 0)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, limit)
    .map(({ other }) => other);
}
