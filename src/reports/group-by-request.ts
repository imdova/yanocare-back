/** The rows of each request, by its id. */
export function groupByRequest<T extends { requestId: { toString(): string } }>(
  rows: T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = row.requestId.toString();
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return groups;
}
