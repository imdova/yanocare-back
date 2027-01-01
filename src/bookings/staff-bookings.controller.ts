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
  bookingCodeSchema,
  declineSchema,
  placeTabSchema,
  slotSchema,
  type Decline,
  type PlaceTab,
  type Slot,
} from './bookings.schemas.js';
import { BookingsService } from './bookings.service.js';
import {
  PlaceBookingsService,
  type PlaceBookingsResponse,
} from './place-bookings.service.js';

/**
 * The answers of a lab or scan centre. Its own staff give them here, or
 * operations do it for them after a phone call.
 */
@Controller('staff/bookings')
@UseGuards(SessionGuard, RolesGuard)
@Roles('provider', 'operations', 'admin')
export class StaffBookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly place: PlaceBookingsService,
  ) {}

  @Get()
  @Roles('provider')
  @ApiOperation({ summary: 'Visits at my branches' })
  list(
    @CurrentUser() user: UserDocument,
    @Query('tab', { schema: placeTabSchema }) tab: PlaceTab,
  ): Promise<PlaceBookingsResponse> {
    return this.place.list(user, tab);
  }

  @Post(':code/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Agree to the items, price and time' })
  confirm(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: slotSchema }) { slotAt }: Slot,
  ): Promise<void> {
    return this.bookings.confirm({ actor, code }, new Date(slotAt));
  }

  @Post(':code/propose')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Offer another time' })
  propose(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: slotSchema }) { slotAt }: Slot,
  ): Promise<void> {
    return this.bookings.propose({ actor, code }, new Date(slotAt));
  }

  @Post(':code/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The place cannot take the visit' })
  decline(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: declineSchema }) { reason }: Decline,
  ): Promise<void> {
    return this.bookings.decline({ actor, code }, reason);
  }

  @Post(':code/arrive')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The patient is at reception' })
  arrive(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
  ): Promise<void> {
    return this.bookings.arrive({ actor, code });
  }

  @Post(':code/complete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The visit happened' })
  complete(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
  ): Promise<void> {
    return this.bookings.finish({ actor, code }, 'completed');
  }

  @Post(':code/no-show')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The patient did not come' })
  noShow(
    @CurrentUser() actor: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
  ): Promise<void> {
    return this.bookings.finish({ actor, code }, 'no_show');
  }
}
