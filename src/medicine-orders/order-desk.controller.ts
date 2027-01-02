import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import {
  assignSchema,
  cancelOrderSchema,
  orderReferenceSchema,
  orderTurnSchema,
  type Assign,
  type CancelOrder,
  type OrderTurn,
} from './medicine-orders.schemas.js';
import { MedicineOrdersService } from './medicine-orders.service.js';
import { OrderDeskService, type OrderFile } from './order-desk.service.js';

/** Our team follows every order. What a pharmacy does is in `pharmacy/orders`. */
@Controller('ops/medicine-orders')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class OrderDeskController {
  constructor(
    private readonly desk: OrderDeskService,
    private readonly orders: MedicineOrdersService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Orders by whose turn it is' })
  list(
    @Query('turn', { schema: orderTurnSchema }) turn: OrderTurn,
  ): ReturnType<OrderDeskService['list']> {
    return this.desk.list(turn);
  }

  @Get(':reference')
  @ApiOperation({ summary: 'Everything about one order' })
  get(
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
  ): Promise<OrderFile> {
    return this.desk.get(reference);
  }

  @Post(':reference/assign')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Choose the pharmacy that answers' })
  assign(
    @CurrentUser() { _id }: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Body({ schema: assignSchema }) { branchId }: Assign,
  ): Promise<void> {
    return this.orders.assign(_id, reference, branchId);
  }

  @Post(':reference/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel before the pharmacy prepares it, and why' })
  cancel(
    @CurrentUser() { _id }: UserDocument,
    @Param('reference', { schema: orderReferenceSchema }) reference: string,
    @Body({ schema: cancelOrderSchema }) input: CancelOrder,
  ): Promise<void> {
    return this.orders.cancelForPatient(_id, reference, input);
  }
}
