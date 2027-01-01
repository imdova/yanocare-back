import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AreasService } from '../areas/areas.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { PatientGuard } from '../auth/patient.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { PatientRecords } from '../lab-scan-requests/patient-records.js';
import {
  maxPrescriptionBytes,
  maxPrescriptionFiles,
} from '../lab-scan-requests/prescription-file.js';
import {
  toBranchResponse,
  type BranchResponse,
} from '../providers/branch.response.js';
import {
  ProvidersService,
  type BranchOfProvider,
} from '../providers/providers.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  toOrderResponse,
  type OrderResponse,
  type StaffOrderResponse,
} from './medicine-order.response.js';
import type { MedicineOrderDocument } from './medicine-order.schema.js';
import {
  acceptOrderSchema,
  answerReturnSchema,
  askReturnSchema,
  assignSchema,
  createOrderSchema,
  orderGroupSchema,
  orderReferenceSchema,
  priceOrderSchema,
  type AcceptOrder,
  type AnswerReturn,
  type AskReturn,
  type Assign,
  type CreateOrder,
  type OrderGroup,
  type PriceOrder,
} from './medicine-orders.schemas.js';
import { MedicineOrdersService } from './medicine-orders.service.js';

const stepSchema = z.enum(['preparing', 'on_the_way', 'delivered']);
type Step = z.infer<typeof stepSchema>;

async function placesOf(
  providers: ProvidersService,
  orders: MedicineOrderDocument[],
): Promise<(order: MedicineOrderDocument) => BranchOfProvider | undefined> {
  const places = await providers.listBranches({
    _id: { $in: orders.flatMap(({ branchId }) => branchId ?? []) },
  });
  return ({ branchId }) => places.find((p) => branchId?.equals(p.branch._id));
}

@Controller('medicine-orders')
@UseGuards(PatientGuard)
export class MedicineOrdersController {
  constructor(
    private readonly orders: MedicineOrdersService,
    private readonly providers: ProvidersService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Order medicines by name, prescription or box' })
  @UseInterceptors(
    FilesInterceptor('photos', maxPrescriptionFiles, {
      limits: { fileSize: maxPrescriptionBytes, fields: 1 },
    }),
  )
  async submit(
    @CurrentUser() user: UserDocument,
    @Body('order', { schema: createOrderSchema }) input: CreateOrder,
    @UploadedFiles() photos: Express.Multer.File[] = [],
  ): Promise<OrderResponse> {
    const order = await this.orders.submit(
      user._id,
      input,
      photos.map(({ buffer }) => buffer),
    );
    return toOrderResponse(order, undefined);
  }

  @Get()
  @ApiOperation({ summary: 'My orders, newest first' })
  async list(@CurrentUser() user: UserDocument): Promise<OrderResponse[]> {
    const orders = await this.orders.listForPatient(user._id);
    const placeOf = await placesOf(this.providers, orders);
    return orders.map((order) => toOrderResponse(order, placeOf(order)));
  }

  @Get(':reference')
  @ApiOperation({ summary: 'One of my orders' })
  async get(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
  ): Promise<OrderResponse> {
    const order = await this.orders.get({ userId, reference });
    return toOrderResponse(
      order,
      (await placesOf(this.providers, [order]))(order),
    );
  }

  @Post(':reference/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Agree to the pharmacy’s answer' })
  accept(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Body({ schema: acceptOrderSchema }) input: AcceptOrder,
  ): Promise<void> {
    return this.orders.accept(user._id, reference, input);
  }

  @Post(':reference/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel before the pharmacy prepares it' })
  cancel(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
  ): Promise<void> {
    return this.orders.cancel(user._id, reference);
  }

  @Post(':reference/return')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ask to give something back' })
  askReturn(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Body({ schema: askReturnSchema }) input: AskReturn,
  ): Promise<void> {
    return this.orders.askReturn(user._id, reference, input);
  }
}

/** A pharmacy answers its own orders. Operations can act for any. */
@Controller('pharmacy/orders')
@UseGuards(SessionGuard, RolesGuard)
@Roles('provider', 'operations', 'admin')
export class PharmacyOrdersController {
  constructor(
    private readonly orders: MedicineOrdersService,
    private readonly providers: ProvidersService,
    private readonly records: PatientRecords,
    private readonly users: UsersService,
    private readonly areas: AreasService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Orders by what happens next' })
  async list(
    @CurrentUser() user: UserDocument,
    @Query('group', { schema: orderGroupSchema }) group: OrderGroup,
  ): Promise<{
    counts: Record<OrderGroup, number>;
    orders: StaffOrderResponse[];
  }> {
    const { orders, counts } = await this.orders.listForStaff(user, group);
    const [placeOf, names, mobiles, areas] = await Promise.all([
      placesOf(this.providers, orders),
      this.records.namesOf(orders.map(({ patientId }) => patientId)),
      this.users.mobilesOf(orders.map(({ userId }) => userId)),
      this.areas.namesById(),
    ]);
    const isPharmacy = user.roles.includes('provider');
    return {
      counts,
      orders: orders.map((order) => {
        const isKnown =
          !isPharmacy ||
          ['accepted', 'preparing', 'on_the_way', 'delivered'].includes(
            order.status,
          );
        const shown = toOrderResponse(order, placeOf(order));
        return {
          ...shown,
          address: isKnown ? shown.address : null,
          files: order.files.map(({ _id, type }) => ({
            id: _id.toString(),
            type,
          })),
          area: areas.get(order.areaId.toString()) ?? null,
          branchId: order.branchId?.toString() ?? null,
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

  @Get('pharmacies')
  @Roles('operations', 'admin')
  @ApiOperation({ summary: 'Pharmacies that can take an order' })
  async pharmacies(): Promise<BranchResponse[]> {
    return (await this.providers.listBranches({ verified: true }))
      .filter(({ provider }) => provider.type === 'pharmacy')
      .map(toBranchResponse);
  }

  @Get(':reference/files/:id')
  @Header('Cache-Control', 'no-store')
  @Header('Cross-Origin-Resource-Policy', 'same-site')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @ApiOperation({ summary: 'Open a photo. Every view is logged' })
  async openFile(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Param('id', { schema: objectIdSchema }) id: string,
  ): Promise<StreamableFile> {
    const { content, type } = await this.orders.openFile(user, reference, id);
    return new StreamableFile(content, { type, disposition: 'inline' });
  }

  @Post(':reference/assign')
  @Roles('operations', 'admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Choose the pharmacy that answers' })
  assign(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Body({ schema: assignSchema }) { branchId }: Assign,
  ): Promise<void> {
    return this.orders.assign(user, reference, branchId);
  }

  @Post(':reference/price')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The pharmacist’s answer, line by line' })
  price(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Body({ schema: priceOrderSchema }) input: PriceOrder,
  ): Promise<void> {
    return this.orders.price(user, reference, input);
  }

  @Post(':reference/steps/:step')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Preparing, on the way, delivered' })
  advance(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Param('step', { schema: stepSchema }) step: Step,
  ): Promise<void> {
    return this.orders.advance(user, reference, step);
  }

  @Post(':reference/return')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Answer a return request' })
  answerReturn(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Body({ schema: answerReturnSchema }) { answer }: AnswerReturn,
  ): Promise<void> {
    return this.orders.answerReturn(user, reference, answer);
  }
}
