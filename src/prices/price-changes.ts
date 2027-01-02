import type { Types } from 'mongoose';
import type { BranchPrice } from './branch-price.schema.js';

type Row = Pick<
  BranchPrice,
  'branchId' | 'slug' | 'price' | 'validFrom' | 'validTo' | 'savedBy'
> & { closedBy?: Types.ObjectId };

export interface PriceMove {
  branchId: string;
  slug: string;
  /** Whole piastres. `null` means not offered. */
  from: number | null;
  to: number | null;
  at: Date;
  by: Types.ObjectId | null;
}

/**
 * Turns price rows back into what people changed, latest first. One change
 * closes a row and opens the next at the same moment; a first price only opens,
 * and a removed price only closes.
 */
export function toMoves(opened: Row[], closed: Row[]): PriceMove[] {
  const moves = new Map<string, PriceMove>();
  const keyOf = ({ branchId, slug }: Row, at: Date) =>
    `${branchId.toString()} ${slug} ${at.getTime()}`;
  for (const row of closed) {
    const at = row.validTo!;
    moves.set(keyOf(row, at), {
      branchId: row.branchId.toString(),
      slug: row.slug,
      from: row.price,
      to: null,
      at,
      by: row.closedBy ?? null,
    });
  }
  for (const row of opened) {
    const key = keyOf(row, row.validFrom);
    moves.set(key, {
      branchId: row.branchId.toString(),
      slug: row.slug,
      from: moves.get(key)?.from ?? null,
      to: row.price,
      at: row.validFrom,
      by: row.savedBy,
    });
  }
  return [...moves.values()].sort(
    (a, b) => b.at.getTime() - a.at.getTime() || order(a, b),
  );
}

const order = (a: PriceMove, b: PriceMove) =>
  a.branchId < b.branchId || (a.branchId === b.branchId && a.slug < b.slug)
    ? -1
    : 1;
