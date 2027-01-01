import type { StepKind } from './visit-steps.js';

/** The words that the two booking services save with each change. */
export const kindOfReason: Record<string, StepKind> = {
  'another time offered': 'proposed',
  'patient accepted the new time': 'accepted_time',
  'patient asked for a new day': 'new_day',
  'patient chose another time': 'new_day',
  'patient cancelled': 'cancelled',
  'team closed': 'cancelled',
  arrived: 'arrived',
  confirmed: 'confirmed',
  completed: 'completed',
  no_show: 'no_show',
};

/** Reads a reason such as "482175-A declined: full". Null for any other words. */
export function readVisitReason(
  reason = '',
): { code: string; kind: StepKind; note: string | null } | null {
  const [, code, words] =
    /^(\d{6}-[A-Z]):?\s*(.+)$/s.exec(reason) ?? ([] as string[]);
  if (!code) return null;
  if (words.startsWith('declined: ')) {
    return { code, kind: 'declined', note: words.slice('declined: '.length) };
  }
  const kind = kindOfReason[words];
  return kind ? { code, kind, note: null } : null;
}
