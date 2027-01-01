import { randomInt } from 'node:crypto';
import type { ClientSession, Model, QueryFilter } from 'mongoose';

/** A short number nobody uses yet, such as YM-482175. */
export async function freeReference<T extends { reference: string }>(
  model: Model<T>,
  prefix: string,
  session: ClientSession,
): Promise<string> {
  for (;;) {
    const reference = `${prefix}-${randomInt(100_000, 1_000_000)}`;
    const taken = await model
      .exists({ reference } as unknown as QueryFilter<T>)
      .session(session);
    if (!taken) return reference;
  }
}
