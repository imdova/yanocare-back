import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { bookingCodeSchema } from '../bookings/bookings.schemas.js';
import { BookingsService } from '../bookings/bookings.service.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { RequestReviewService } from '../lab-scan-requests/request-review.service.js';
import { PatientNotifier } from '../notifications/patient-notifier.js';
import {
  toOffersResponse,
  type OffersResponse,
} from '../offers/offers.response.js';
import { sendOffersSchema, type SendOffers } from '../offers/offers.schemas.js';
import { OffersService } from '../offers/offers.service.js';
import {
  askQuestionSchema,
  confirmBookingSchema,
  declineBookingSchema,
  setItemsSchema,
  type AskQuestion,
  type ConfirmBooking,
  type DeclineBooking,
  type SetItems,
} from './operations.schemas.js';

/** What the operations team does for a request, after talking to the places. */
@Controller('ops')
@UseGuards(SessionGuard, RolesGuard)
@Roles('operations', 'admin')
export class OperationsController {
  constructor(
    private readonly review: RequestReviewService,
    private readonly offers: OffersService,
    private readonly bookings: BookingsService,
    private readonly notifier: PatientNotifier,
  ) {}

  @Put('requests/:reference/items')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Save the items read from the prescription' })
  setItems(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: setItemsSchema }) { items }: SetItems,
  ): Promise<void> {
    return this.review.setItems(user._id, reference, items);
  }

  @Post('requests/:reference/question')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ask the patient about an unclear line' })
  async ask(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: askQuestionSchema }) { question }: AskQuestion,
  ): Promise<void> {
    const request = await this.review.ask(user._id, reference, question);
    await this.notifier.notify(request, 'question');
  }

  @Post('requests/:reference/offers')
  @ApiOperation({ summary: 'Send up to three offers to the patient' })
  async sendOffers(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
    @Body({ schema: sendOffersSchema }) input: SendOffers,
  ): Promise<OffersResponse> {
    return toOffersResponse(await this.offers.send(user._id, reference, input));
  }

  @Post('bookings/:code/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The place agreed to the items, price and time' })
  confirm(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: confirmBookingSchema }) { slotAt }: ConfirmBooking,
  ): Promise<void> {
    return this.bookings.confirm(user._id, code, new Date(slotAt));
  }

  @Post('bookings/:code/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The place cannot take the visit' })
  decline(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: declineBookingSchema }) { reason }: DeclineBooking,
  ): Promise<void> {
    return this.bookings.decline(user._id, code, reason);
  }

  @Post('bookings/:code/complete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The visit happened' })
  complete(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
  ): Promise<void> {
    return this.bookings.finish(user._id, code, 'completed');
  }

  @Post('bookings/:code/no-show')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'The patient did not come' })
  noShow(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
  ): Promise<void> {
    return this.bookings.finish(user._id, code, 'no_show');
  }
}
