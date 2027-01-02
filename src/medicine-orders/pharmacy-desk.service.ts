import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import type { LocalizedText } from '../infrastructure/http/localized-text.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { ProvidersService } from '../providers/providers.service.js';
import { TeamRulesService } from '../team-rules/team-rules.service.js';
import {
  toOrderResponse,
  type OrderResponse,
} from './medicine-order.response.js';
import {
  MedicineOrder,
  type MedicineOrderDocument,
} from './medicine-order.schema.js';
import { pharmacyViews, type PharmacyView } from './medicine-orders.schemas.js';
import { dueAtOf, hasOpenReturn, openReturn, sinceOf } from './order-clock.js';

const ordersIn: Record<PharmacyView, QueryFilter<MedicineOrder>> = {
  price: { status: 'checking' },
  patient: { status: 'priced' },
  prepare: { status: { $in: ['accepted', 'preparing'] } },
  delivery: { status: 'on_the_way' },
  returns: openReturn,
  done: {
    status: { $in: ['delivered', 'cancelled'] },
    $nor: [openReturn],
  },
};

export interface PharmacyOrder extends OrderResponse {
  /** When the next step started to wait, and when that is late. */
  since: string;
  dueAt: string | null;
  files: { id: string; type: string }[];
  area: LocalizedText | null;
  /** Only between the patient's yes and the delivery, or for a return. */
  patient: { name: string; mobile: string } | null;
}

export interface PharmacyDesk {
  places: { provider: LocalizedText; branch: LocalizedText }[];
  counts: Record<PharmacyView, number>;
  orders: PharmacyOrder[];
}

/** The orders of one pharmacy, and only what it needs to know for them. */
@Injectable()
export class PharmacyDeskService {
  constructor(
    @InjectModel(MedicineOrder.name)
    private readonly orders: Model<MedicineOrder>,
    private readonly providers: ProvidersService,
    private readonly records: PatientRecords,
    private readonly users: UsersService,
    private readonly areas: AreasService,
    private readonly rules: TeamRulesService,
  ) {}

  /** The longest wait first. Finished orders show the newest. */
  async list(
    { branchIds }: UserDocument,
    view: PharmacyView,
  ): Promise<PharmacyDesk> {
    const filterOf = (name: PharmacyView) => ({
      ...ordersIn[name],
      branchId: { $in: branchIds },
    });
    const direction = view === 'done' ? -1 : 1;
    const [orders, places, areas, deadline, ...counts] = await Promise.all([
      this.orders
        .find(filterOf(view))
        .sort(
          view === 'returns'
            ? { 'return.askedAt': direction }
            : { statusSince: direction },
        )
        .limit(100),
      this.providers.listBranches({ _id: { $in: branchIds } }),
      this.areas.namesById(),
      this.rules.deadlines(),
      ...pharmacyViews.map((name) =>
        this.orders.countDocuments(filterOf(name)),
      ),
    ]);
    const known = orders.filter(needsPatient);
    const [names, mobiles] = await Promise.all([
      this.records.namesOf(known.map(({ patientId }) => patientId)),
      this.users.mobilesOf(known.map(({ userId }) => userId)),
    ]);
    return {
      places: places.map(({ provider, branch }) => ({
        provider: { ar: provider.nameAr, en: provider.nameEn },
        branch: { ar: branch.nameAr, en: branch.nameEn },
      })),
      counts: Object.fromEntries(
        pharmacyViews.map((name, index) => [name, counts[index]]),
      ) as Record<PharmacyView, number>,
      orders: orders.map((order) => {
        const isKnown = needsPatient(order);
        const shown = toOrderResponse(
          order,
          places.find(({ branch }) => order.branchId?.equals(branch._id)),
        );
        return {
          ...shown,
          address: isKnown ? shown.address : null,
          since: sinceOf(order).toISOString(),
          dueAt: dueAtOf(order, deadline)?.toISOString() ?? null,
          files: order.files.map(({ _id, type }) => ({
            id: _id.toString(),
            type,
          })),
          area: areas.get(order.areaId.toString()) ?? null,
          patient: isKnown
            ? {
                name: names.get(order.patientId.toString()) ?? '',
                mobile: mobiles.get(order.userId.toString()) ?? '',
              }
            : null,
        };
      }),
    };
  }
}

const needsPatient = (order: MedicineOrderDocument) =>
  ['accepted', 'preparing', 'on_the_way'].includes(order.status) ||
  hasOpenReturn(order);
