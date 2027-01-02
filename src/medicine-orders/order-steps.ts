import type { Types } from 'mongoose';
import type { AuditEntry } from '../audit/audit.service.js';
import { onePerSitting } from '../audit/one-per-sitting.js';
import type { MedicineOrder, OrderStatus } from './medicine-order.schema.js';

export type OrderStepKind =
  OrderStatus | 'photos_viewed' | 'return_asked' | 'return_answered';

export interface OrderStep {
  kind: OrderStepKind;
  at: Date;
  actorUserId: Types.ObjectId;
  /** The pharmacy it was sent to. */
  branchId?: Types.ObjectId;
  /** Free text, or the key of a reason to cancel. */
  note: string | null;
}

/** Everything that happened to one order, oldest first. */
export function orderSteps(
  {
    events,
    return: back,
    userId,
  }: Pick<MedicineOrder, 'events' | 'return' | 'userId'>,
  views: AuditEntry[],
): OrderStep[] {
  const steps: OrderStep[] = [
    ...events.map(({ to, at, actorUserId, branchId, reason, text }) => ({
      kind: to,
      at,
      actorUserId,
      branchId,
      note: text ?? reason ?? null,
    })),
    ...onePerSitting(views).map(({ at, actorUserId }) => ({
      kind: 'photos_viewed' as const,
      at,
      actorUserId,
      note: null,
    })),
  ];
  if (back) {
    steps.push({
      kind: 'return_asked',
      at: back.askedAt,
      actorUserId: userId,
      note: back.reason,
    });
  }
  if (back?.answeredAt && back.answeredBy) {
    steps.push({
      kind: 'return_answered',
      at: back.answeredAt,
      actorUserId: back.answeredBy,
      note: back.answer ?? null,
    });
  }
  return steps.sort((a, b) => a.at.getTime() - b.at.getTime());
}
