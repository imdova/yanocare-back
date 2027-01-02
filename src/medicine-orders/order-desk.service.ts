import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter, Types } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService, type Actor } from '../auth/users.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import {
  TeamRulesService,
  type Deadline,
} from '../team-rules/team-rules.service.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import {
  ProvidersService,
  type BranchOfProvider,
} from '../providers/providers.service.js';
import {
  toOrderResponse,
  type OrderResponse,
} from './medicine-order.response.js';
import {
  MedicineOrder,
  orderTotal,
  type MedicineOrderDocument,
} from './medicine-order.schema.js';
import { orderTurns, type OrderTurn } from './medicine-orders.schemas.js';
import { orderSteps, type OrderStepKind } from './order-steps.js';

const openReturn = {
  return: { $exists: true },
  'return.answer': { $exists: false },
} as const;

const ordersOf: Record<OrderTurn, QueryFilter<MedicineOrder>> = {
  team: { status: 'submitted' },
  pharmacy: { status: 'checking' },
  patient: { status: 'priced' },
  delivery: { status: { $in: ['accepted', 'preparing', 'on_the_way'] } },
  returns: openReturn,
  done: {
    status: { $in: ['delivered', 'cancelled'] },
    $nor: [openReturn],
  },
};

export interface OrderRow extends Pick<
  MedicineOrder,
  'reference' | 'status' | 'deliverAt'
> {
  /** When the next step started to wait. */
  since: string;
  /** When that is late. Null for steps without a limit. */
  dueAt: string | null;
  area: LocalizedText | null;
  itemCount: number;
  fileCount: number;
  pharmacy: { provider: LocalizedText; branch: LocalizedText } | null;
  /** Whole piastres. Null until the pharmacist answers. */
  total: number | null;
  /** The patient wants to give something back, and nobody answered. */
  hasReturn: boolean;
}

export interface PharmacyChoice {
  id: string;
  provider: LocalizedText;
  branch: LocalizedText;
  area: LocalizedText | null;
  phone: string;
  /** In the patient's own area. */
  isNear: boolean;
  /** Orders that wait for its answer now. */
  waiting: number;
}

export interface OrderFile extends OrderResponse {
  since: string;
  area: LocalizedText | null;
  files: { id: string; type: string }[];
  branchId: string | null;
  /** `id` opens the patient's file, which asks for a reason. */
  patient: { id: string; name: string; mobile: string };
  /** Empty once the pharmacist has answered. */
  pharmacies: PharmacyChoice[];
  steps: (Actor & {
    kind: OrderStepKind;
    at: string;
    note: string | null;
    pharmacy: LocalizedText | null;
  })[];
}

/** What our own team sees. Pharmacies have their own, narrower list. */
@Injectable()
export class OrderDeskService {
  constructor(
    @InjectModel(MedicineOrder.name)
    private readonly orders: Model<MedicineOrder>,
    private readonly providers: ProvidersService,
    private readonly records: PatientRecords,
    private readonly users: UsersService,
    private readonly areas: AreasService,
    private readonly audit: AuditService,
    private readonly rules: TeamRulesService,
  ) {}

  /** The longest wait first. Finished orders show the newest. */
  async list(
    turn: OrderTurn,
  ): Promise<{ counts: Record<OrderTurn, number>; orders: OrderRow[] }> {
    const order = turn === 'done' ? -1 : 1;
    const [orders, areas, deadline, ...counts] = await Promise.all([
      this.orders
        .find(ordersOf[turn])
        .sort(
          turn === 'returns'
            ? { 'return.askedAt': order }
            : { statusSince: order },
        )
        .limit(100),
      this.areas.namesById(),
      this.rules.deadlines(),
      ...orderTurns.map((name) => this.orders.countDocuments(ordersOf[name])),
    ]);
    const places = await this.places(orders.flatMap((o) => o.branchId ?? []));
    return {
      counts: Object.fromEntries(
        orderTurns.map((name, index) => [name, counts[index]]),
      ) as Record<OrderTurn, number>,
      orders: orders.map((row) => {
        const place = places.get(String(row.branchId));
        return {
          reference: row.reference,
          status: row.status,
          deliverAt: row.deliverAt,
          since: sinceOf(row).toISOString(),
          dueAt: dueAtOf(row, deadline)?.toISOString() ?? null,
          area: areas.get(row.areaId.toString()) ?? null,
          itemCount: row.items.length,
          fileCount: row.files.length,
          pharmacy: place ? namesOf(place) : null,
          total: row.lines.length > 0 ? orderTotal(row) : null,
          hasReturn: hasOpenReturn(row),
        };
      }),
    };
  }

  async get(reference: string): Promise<OrderFile> {
    const order = await this.orders.findOne({ reference });
    if (!order) throw new ApiException('order_not_found');
    const canMove = order.status === 'submitted' || order.status === 'checking';
    const steps = orderSteps(order, await this.audit.list(reference));
    const [areas, names, mobile, pharmacies, places, actors] =
      await Promise.all([
        this.areas.namesById(),
        this.records.namesOf([order.patientId]),
        this.users.mobileOf(order.userId),
        canMove ? this.pharmacies(order.areaId) : [],
        this.places(
          [order, ...steps].flatMap(({ branchId }) => branchId ?? []),
        ),
        this.users.actorsOf(steps.map(({ actorUserId }) => actorUserId)),
      ]);
    return {
      ...toOrderResponse(order, places.get(String(order.branchId))),
      since: sinceOf(order).toISOString(),
      area: areas.get(order.areaId.toString()) ?? null,
      files: order.files.map(({ _id, type }) => ({
        id: _id.toString(),
        type,
      })),
      branchId: order.branchId?.toString() ?? null,
      patient: {
        id: order.userId.toString(),
        name: names.get(order.patientId.toString()) ?? '',
        mobile,
      },
      pharmacies,
      steps: steps.map(({ kind, at, actorUserId, branchId, note }) => ({
        kind,
        at: at.toISOString(),
        ...actors(actorUserId),
        note,
        pharmacy: namesOfMaybe(places.get(String(branchId))),
      })),
    };
  }

  /** In the patient's area first, and then the ones with the least to answer. */
  private async pharmacies(areaId: Types.ObjectId): Promise<PharmacyChoice[]> {
    const [places, areas, waiting] = await Promise.all([
      this.providers.listBranches({ verified: true }),
      this.areas.namesById(),
      this.orders.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { status: 'checking' } },
        { $group: { _id: '$branchId', count: { $sum: 1 } } },
      ]),
    ]);
    const counts = new Map(
      waiting.map(({ _id, count }) => [_id.toString(), count]),
    );
    return places
      .filter(({ provider }) => provider.type === 'pharmacy')
      .map(({ provider, branch }) => ({
        id: branch._id.toString(),
        ...namesOf({ provider, branch }),
        area: areas.get(branch.areaId.toString()) ?? null,
        phone: branch.phone,
        isNear: areaId.equals(branch.areaId),
        waiting: counts.get(branch._id.toString()) ?? 0,
      }))
      .sort(
        (a, b) => Number(b.isNear) - Number(a.isNear) || a.waiting - b.waiting,
      );
  }

  private async places(
    ids: Types.ObjectId[],
  ): Promise<Map<string, BranchOfProvider>> {
    const places = await this.providers.listBranches({ _id: { $in: ids } });
    return new Map(places.map((place) => [place.branch._id.toString(), place]));
  }
}

const hasOpenReturn = ({ return: back }: MedicineOrderDocument) =>
  back !== undefined && back.answer === undefined;

const sinceOf = (order: MedicineOrderDocument) =>
  hasOpenReturn(order) ? order.return!.askedAt : order.statusSince;

/** After the pharmacy starts to prepare it, nobody promised a time. */
function dueAtOf(
  order: MedicineOrderDocument,
  deadline: Deadline,
): Date | null {
  if (hasOpenReturn(order)) return deadline('orderReturn', sinceOf(order));
  return ['submitted', 'checking', 'priced', 'accepted'].includes(order.status)
    ? deadline('order', order.statusSince)
    : null;
}

const namesOf = ({ provider, branch }: BranchOfProvider) => ({
  provider: { ar: provider.nameAr, en: provider.nameEn },
  branch: { ar: branch.nameAr, en: branch.nameEn },
});

const namesOfMaybe = (place?: BranchOfProvider) =>
  place ? namesOf(place).provider : null;
