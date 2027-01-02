/** Between the two in the middle when their number is even. Needs at least one. */
export function middleOf(numbers: number[]): number {
  const sorted = numbers.toSorted((a, b) => a - b);
  const half = (sorted.length - 1) / 2;
  return Math.round((sorted[Math.floor(half)] + sorted[Math.ceil(half)]) / 2);
}
