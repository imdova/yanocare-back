import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Types, type Connection, type Model, type QueryFilter } from 'mongoose';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { UserDocument } from '../auth/user.schema.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import { CommissionsService } from '../finance/commissions.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import {
  healthConsentVersions,
  termsVersion,
} from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import { PrivateUploads } from '../lab-scan-requests/private-uploads.js';
import {
  PatientNotifier,
  type PatientMessage,
} from '../notifications/patient-notifier.js';
import { PlaceNotifier } from '../notifications/place-notifier.js';
import { PersonalData } from '../personal-data/personal-data.js';
import { ProvidersService } from '../providers/providers.service.js';
import { freeReference } from '../shared/free-reference.js';
import {
  MedicineOrder,
  orderTotal,
  type MedicineOrderDocument,
  type OrderEvent,
  type OrderStatus,
} from './medicine-order.schema.js';
import type {
  AcceptOrder,
  AskReturn,
  CancelOrder,
  CreateOrder,
  OrderGroup,
  PriceOrder,
} from './medicine-orders.schemas.js';

const groups: Record<OrderGroup, OrderStatus[]> = {
  open: ['submitted', 'checking', 'priced'],
  moving: ['accepted', 'preparing', 'on_the_way'],
  done: ['delivered', 'cancelled'],
};
/** What the pharmacy does next, one step at a time. */
const nextStep: Partial<Record<OrderStatus, OrderStatus>> = {
  accepted: 'preparing',
  preparing: 'on_the_way',
  on_the_way: 'delivered',
};
const cancellable: OrderStatus[] = [
  'submitted',
  'checking',
  'priced',
  'accepted',
];

type NewEvent = Omit<OrderEvent, 'actorUserId' | 'at'>;

interface OrderFilter {
  reference: string;
  userId?: Types.ObjectId;
  branchId?: { $in: Types.ObjectId[] };
}

@Injectable()
export class MedicineOrdersService implements OnModuleInit {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(MedicineOrder.name)
    private readonly orders: Model<MedicineOrder>,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
    private readonly providers: ProvidersService,
    private readonly records: PatientRecords,
    private readonly uploads: PrivateUploads,
    private readonly commissions: CommissionsService,
    private readonly patientNotifier: PatientNotifier,
    private readonly placeNotifier: PlaceNotifier,
    private readonly audit: AuditService,
    private readonly personalData: PersonalData,
  ) {}

  onModuleInit(): void {
    this.personalData.add({
      name: 'medicineOrders',
      export: async (userId) =>
        (await this.listForPatient(userId)).map((order) => ({
          reference: order.reference,
          status: order.status,
          items: order.items,
          prices: order.lines,
          address: order.address ?? null,
          notes: order.events.flatMap(({ text }) => text ?? []),
          at: order.createdAt,
        })),
      erase: (userId) => this.erase(userId),
      sent: {
        list: async (userId) =>
          (await this.orders.find({ userId })).map((order) => ({
            id: order._id.toString(),
            kind: 'medicines',
            reference: order.reference,
            patientId: order.patientId.toString(),
            isOpen: isOpen(order),
          })),
        withdraw: async (userId, id) => {
          const order = await this.orders.findOne({ userId, _id: id });
          if (!order) throw new ApiException('order_not_found');
          // The pharmacy needs the address until it arrives.
          if (isOpen(order) && !cancellable.includes(order.status)) {
            throw new ApiException('order_is_coming');
          }
          await this.eraseOne(order);
        },
      },
    });
  }

  listForPatient(userId: Types.ObjectId): Promise<MedicineOrderDocument[]> {
    return this.orders.find({ userId }).sort({ createdAt: -1 }).limit(50);
  }

  async get(filter: OrderFilter): Promise<MedicineOrderDocument> {
    const order = await this.orders.findOne({ ...filter });
    if (!order) throw new ApiException('order_not_found');
    return order;
  }

  /** Sending the same form again returns the first order. */
  async submit(
    userId: Types.ObjectId,
    input: CreateOrder,
    photos: Buffer[],
  ): Promise<MedicineOrderDocument> {
    const { submissionId, patient, area: areaSlug, ...order } = input;
    const earlier = await this.orders.findOne({ userId, submissionId });
    if (earlier) return earlier;
    if (order.items.length === 0 && photos.length === 0) {
      throw new ApiException('request_empty');
    }
    const area = await this.areas.requireBySlug(areaSlug);
    await this.services.requireBookable('medicines', areaSlug);

    return this.uploads.keepFor(photos, (files) =>
      this.connection.transaction(async (session) => {
        const person = await this.records.savePerson(userId, patient, session);
        const now = new Date();
        const [saved] = await this.orders.create(
          [
            {
              userId,
              submissionId,
              patientId: person._id,
              areaId: area._id,
              address: order.address,
              deliverAt: order.deliverAt,
              substitutes: order.substitutes,
              items: order.items,
              locale: order.locale,
              files,
              reference: await freeReference(this.orders, 'YM', session),
              status: 'submitted',
              statusSince: now,
              events: [{ to: 'submitted', actorUserId: userId, at: now }],
            },
          ],
          { session },
        );
        await this.records.recordConsents(
          { userId, patientId: person._id, requestId: saved._id },
          [
            {
              purpose: 'health_data',
              textVersion: healthConsentVersions[patient.relation],
            },
            { purpose: 'terms', textVersion: termsVersion },
          ],
          session,
        );
        return saved;
      }),
    );
  }

  /** Operations choose who answers. Changing it starts the check again. */
  async assign(
    actorUserId: Types.ObjectId,
    reference: string,
    branchId: string,
  ): Promise<void> {
    const { branch, provider } =
      await this.providers.requireVerifiedBranch(branchId);
    if (provider.type !== 'pharmacy')
      throw new ApiException('branch_not_found');
    await this.change({ reference }, actorUserId, (order) => {
      requireStatus(order, 'submitted', 'checking');
      order.branchId = branch._id;
      return { to: 'checking', branchId: branch._id };
    });
    await this.placeNotifier.newRequest(branch._id, '/pharmacy');
  }

  /** A licensed pharmacist checked every line. */
  async price(
    actor: UserDocument,
    reference: string,
    { lines, deliveryFee, note }: PriceOrder,
  ): Promise<void> {
    const order = await this.change(
      this.asPharmacy(actor, reference),
      actor._id,
      (row) => {
        requireStatus(row, 'checking', 'priced');
        const isAllowed =
          row.substitutes === 'ask' || lines.every((l) => !l.insteadOf);
        if (!isAllowed) throw new ApiException('validation_failed');
        row.set({
          lines: lines.map(({ price, ...line }) => ({
            ...line,
            price: price ?? undefined,
            wanted: true,
          })),
          deliveryFee,
          note,
        });
        return { to: 'priced' };
      },
    );
    await this.tell(order, 'order_priced');
  }

  async accept(
    userId: Types.ObjectId,
    reference: string,
    { refusedLines, total }: AcceptOrder,
  ): Promise<void> {
    const { branchId } = await this.change(
      { userId, reference },
      userId,
      (order) => {
        if (order.status === 'accepted') return 'accepted';
        requireStatus(order, 'priced');
        for (const line of order.lines) {
          // Only another brand can be refused. The rest was asked for.
          const isRefused = refusedLines.includes(line._id.toString());
          line.wanted = !(line.insteadOf && isRefused);
        }
        const hasSomething = order.lines.some((l) => l.wanted && l.price);
        if (!hasSomething || orderTotal(order) !== total) {
          throw new ApiException('request_changed');
        }
        return 'accepted';
      },
    );
    await this.placeNotifier.newRequest(branchId!, '/pharmacy');
  }

  async cancel(userId: Types.ObjectId, reference: string): Promise<void> {
    await this.change({ userId, reference }, userId, (order) => {
      if (order.status !== 'cancelled') requireStatus(order, ...cancellable);
      return 'cancelled';
    });
  }

  /** The patient asked us to, or nobody can prepare it. */
  async cancelForPatient(
    actorUserId: Types.ObjectId,
    reference: string,
    details: CancelOrder,
  ): Promise<void> {
    const order = await this.change({ reference }, actorUserId, (row) => {
      requireStatus(row, ...cancellable);
      return { to: 'cancelled', ...details };
    });
    await this.tell(order, 'closed');
  }

  /** Preparing, then on the way, then delivered. */
  async advance(
    actor: UserDocument,
    reference: string,
    to: OrderStatus,
  ): Promise<void> {
    const order = await this.change(
      this.asPharmacy(actor, reference),
      actor._id,
      (row) => {
        if (nextStep[row.status] !== to) {
          throw new ApiException('request_changed');
        }
        return to;
      },
    );
    if (to === 'on_the_way') await this.tell(order, 'order_on_the_way');
  }

  async askReturn(
    userId: Types.ObjectId,
    reference: string,
    { items, reason }: AskReturn,
  ): Promise<void> {
    await this.change({ userId, reference }, userId, (order) => {
      requireStatus(order, 'delivered');
      if (order.return) throw new ApiException('request_changed');
      order.return = { items, reason, askedAt: new Date() };
      return order.status;
    });
  }

  async answerReturn(
    actor: UserDocument,
    reference: string,
    answer: string,
  ): Promise<void> {
    await this.change(this.asPharmacy(actor, reference), actor._id, (order) => {
      if (!order.return) throw new ApiException('request_changed');
      order.return.answer = answer;
      order.return.answeredAt = new Date();
      order.return.answeredBy = actor._id;
      order.markModified('return');
      return order.status;
    });
  }

  /** A pharmacy sees its own. */
  async listForPharmacy(
    { branchIds }: UserDocument,
    group: OrderGroup,
  ): Promise<{
    orders: MedicineOrderDocument[];
    counts: Record<OrderGroup, number>;
  }> {
    const scope: QueryFilter<MedicineOrder> = { branchId: { $in: branchIds } };
    const count = (name: OrderGroup) =>
      this.orders.countDocuments({ ...scope, status: { $in: groups[name] } });
    const [orders, open, moving, done] = await Promise.all([
      this.orders
        .find({ ...scope, status: { $in: groups[group] } })
        .sort({ statusSince: group === 'done' ? -1 : 1 })
        .limit(100),
      count('open'),
      count('moving'),
      count('done'),
    ]);
    return { orders, counts: { open, moving, done } };
  }

  /** The view is written down before the photo opens. */
  async openFile(
    actor: UserDocument,
    reference: string,
    fileId: string,
  ): Promise<{ content: Buffer; type: string }> {
    const order = await this.get(this.asPharmacy(actor, reference));
    const file = order.files.find(({ _id }) => _id.toString() === fileId);
    if (!file) throw new ApiException('order_not_found');
    await this.audit.record(actor._id, 'order_file_viewed', reference);
    return { content: await this.uploads.read(file), type: file.type };
  }

  private asPharmacy(
    { roles, branchIds }: UserDocument,
    reference: string,
  ): OrderFilter {
    return roles.includes('provider')
      ? { reference, branchId: { $in: branchIds } }
      : { reference };
  }

  private tell(
    { userId, locale, reference }: MedicineOrderDocument,
    message: PatientMessage,
  ): Promise<void> {
    return this.patientNotifier.tell(
      { userId, locale, path: `/account/orders/${reference}` },
      message,
    );
  }

  /**
   * `work` returns the status to move to, or an event that is kept even when
   * the status stays. Changes never run side by side.
   */
  private change(
    filter: OrderFilter,
    actorUserId: Types.ObjectId,
    work: (order: MedicineOrderDocument) => OrderStatus | NewEvent,
  ): Promise<MedicineOrderDocument> {
    return this.connection.transaction(async (session) => {
      const order = await this.orders.findOneAndUpdate(
        { ...filter },
        { $inc: { revision: 1 } },
        { session, returnDocument: 'after' },
      );
      if (!order) throw new ApiException('order_not_found');
      const result = work(order);
      const event = typeof result === 'string' ? { to: result } : result;
      const { to } = event;
      if (to !== order.status || event === result) {
        const at = new Date();
        order.status = to;
        order.statusSince = at;
        order.events.push({ ...event, actorUserId, at });
      }
      await order.save({ session });
      if (to === 'delivered') {
        await this.commissions.follow(
          {
            _id: order._id,
            code: order.reference,
            status: 'completed',
            branchId: order.branchId!,
            amount: orderTotal(order) - (order.deliveryFee ?? 0),
            createdAt: order.createdAt,
          },
          session,
        );
      }
      return order;
    });
  }

  private async erase(userId: Types.ObjectId): Promise<void> {
    for (const order of await this.orders.find({ userId })) {
      await this.eraseOne(order);
    }
  }

  private async eraseOne(order: MedicineOrderDocument): Promise<void> {
    if (cancellable.includes(order.status)) {
      await this.cancel(order.userId, order.reference);
    }
    await this.uploads.remove(order.files);
    await this.orders.updateOne(
      { _id: order._id },
      {
        $unset: { address: 1, note: 1, 'events.$[].text': 1 },
        $set: { files: [] },
      },
    );
  }
}

const isOpen = ({ status }: MedicineOrderDocument) =>
  status !== 'delivered' && status !== 'cancelled';

function requireStatus(
  { status }: MedicineOrderDocument,
  ...allowed: OrderStatus[]
): void {
  if (!allowed.includes(status)) throw new ApiException('request_changed');
}
