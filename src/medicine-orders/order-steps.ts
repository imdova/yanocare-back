import type { Types } from 'mongoose';
import type { AuditEntry } from '../audit/audit.service.js';
import { onePerSitting } from '../audit/one-per-sitting.js';
import type {
  MedicineOrder,
  OrderEvent,
  OrderStatus,
} from './medicine-order.schema.js';

export type OrderStepKind =
  | OrderStatus
  | 'declined'
  | 'photos_viewed'
  | 'return_asked'
  | 'return_answered';

export interface OrderStep {
  kind: OrderStepKind;
  at: Date;
  actorUserId: Types.ObjectId;
  /** The pharmacy it was sent to. */
  branchId?: Types.ObjectId;
  /** Free text, or the key of a reason to cancel or decline. */
  note: string | null;
}

/** Back with our team, because this pharmacy cannot prepare it. */
export const isDecline = ({ to, branchId }: OrderEvent) =>
  to === 'submitted' && branchId !== undefined;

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
    ...events.map((event) => ({
      kind: isDecline(event) ? ('declined' as const) : event.to,
      at: event.at,
      actorUserId: event.actorUserId,
      branchId: event.branchId,
      note: event.text ?? event.reason ?? null,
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
