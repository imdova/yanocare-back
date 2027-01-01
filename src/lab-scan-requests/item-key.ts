import type { RequestedItem } from './lab-scan-request.schema.js';

/** The same scan on the other side is a different item. */
export function itemKey({
  slug,
  side,
}: Pick<RequestedItem, 'slug' | 'side'>): string {
  return side ? `${slug}:${side}` : slug;
}
