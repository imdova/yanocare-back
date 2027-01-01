import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import type { BranchOfProvider } from '../providers/providers.service.js';
import {
  orderTotal,
  type MedicineOrder,
  type MedicineOrderDocument,
} from './medicine-order.schema.js';

export interface OrderResponse extends Pick<
  MedicineOrder,
  'reference' | 'status' | 'deliverAt' | 'substitutes'
> {
  createdAt: string;
  statusSince: string;
  items: { name: string; quantity: number }[];
  fileCount: number;
  address: string | null;
  pharmacy: {
    provider: LocalizedText;
    branch: LocalizedText;
    phone: string;
  } | null;
  /** Prices are whole piastres. `null` means not available. */
  lines: {
    id: string;
    name: string;
    quantity: number;
    price: number | null;
    insteadOf: string | null;
    wanted: boolean;
  }[];
  deliveryFee: number | null;
  total: number | null;
  note: string | null;
  return: { items: string[]; reason: string; answer: string | null } | null;
}

export interface StaffOrderResponse extends OrderResponse {
  files: { id: string; type: string }[];
  area: LocalizedText | null;
  branchId: string | null;
  /** A pharmacy learns who it is once the patient accepts. */
  patient: { name: string; mobile: string } | null;
}

export function toOrderResponse(
  order: MedicineOrderDocument,
  place: BranchOfProvider | undefined,
): OrderResponse {
  const { lines, deliveryFee } = order;
  return {
    reference: order.reference,
    status: order.status,
    deliverAt: order.deliverAt,
    substitutes: order.substitutes,
    createdAt: order.createdAt.toISOString(),
    statusSince: order.statusSince.toISOString(),
    items: order.items.map(({ name, quantity }) => ({ name, quantity })),
    fileCount: order.files.length,
    address: order.address ?? null,
    pharmacy: place
      ? {
          provider: { ar: place.provider.nameAr, en: place.provider.nameEn },
          branch: { ar: place.branch.nameAr, en: place.branch.nameEn },
          phone: place.branch.phone,
        }
      : null,
    lines: lines.map((line) => ({
      id: line._id.toString(),
      name: line.name,
      quantity: line.quantity,
      price: line.price ?? null,
      insteadOf: line.insteadOf ?? null,
      wanted: line.wanted,
    })),
    deliveryFee: deliveryFee ?? null,
    total: lines.length > 0 ? orderTotal(order) : null,
    note: order.note ?? null,
    return: order.return
      ? {
          items: order.return.items,
          reason: order.return.reason,
          answer: order.return.answer ?? null,
        }
      : null,
  };
}
