import type { Connection, QueryFilter, Types } from 'mongoose';

/** How many rows match for each value of a field, by its id. */
export async function countBy<T>(
  connection: Connection,
  entity: new () => T,
  field: keyof T & string,
  where: QueryFilter<T>,
): Promise<Map<string, number>> {
  const rows = await connection
    .model<T>(entity.name)
    .aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: where },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    ]);
  return new Map(rows.map(({ _id, count }) => [String(_id), count]));
}
