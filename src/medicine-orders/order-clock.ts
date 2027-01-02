import type { Deadline } from '../team-rules/team-rules.service.js';
import type { MedicineOrderDocument } from './medicine-order.schema.js';

/** The patient wants to give something back, and nobody answered. */
export const openReturn = {
  return: { $exists: true },
  'return.answer': { $exists: false },
} as const;

export const hasOpenReturn = ({ return: back }: MedicineOrderDocument) =>
  back !== undefined && back.answer === undefined;

/** When the next step started to wait. */
export const sinceOf = (order: MedicineOrderDocument) =>
  hasOpenReturn(order) ? order.return!.askedAt : order.statusSince;

/** After the pharmacy starts to prepare it, nobody promised a time. */
export function dueAtOf(
  order: MedicineOrderDocument,
  deadline: Deadline,
): Date | null {
  if (hasOpenReturn(order)) return deadline('orderReturn', sinceOf(order));
  return ['submitted', 'checking', 'priced', 'accepted'].includes(order.status)
    ? deadline('order', order.statusSince)
    : null;
}
