import type { AuditEntry } from './audit.service.js';

const sameSitting = 10 * 60_000;

/** Opening three pages, or the same page twice, is one visit to the file. */
export function onePerSitting(views: AuditEntry[]): AuditEntry[] {
  const last = new Map<string, number>();
  return [...views]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .filter(({ actorUserId, at }) => {
      const before = last.get(actorUserId.toString());
      last.set(actorUserId.toString(), at.getTime());
      return before === undefined || at.getTime() - before > sameSitting;
    });
}
