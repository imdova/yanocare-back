import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PatientGuard } from '../auth/patient.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { referenceSchema } from '../lab-scan-requests/lab-scan-requests.schemas.js';
import { toBookingResponse, type BookingResponse } from './booking.response.js';
import {
  bookingCodeSchema,
  bookingFeedbackSchema,
  rescheduleSchema,
  reviewSchema,
  slotSchema,
  type BookingFeedback,
  type Reschedule,
  type Review,
  type Slot,
} from './bookings.schemas.js';
import { BookingsService } from './bookings.service.js';

@Controller()
@UseGuards(PatientGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('requests/:reference/bookings')
  @ApiOperation({ summary: 'The visits booked for my request' })
  async list(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<BookingResponse[]> {
    const bookings = await this.bookings.list(user._id, reference);
    return bookings.map(toBookingResponse);
  }

  @Post('requests/:reference/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel my request and its visits' })
  cancel(
    @CurrentUser() user: UserDocument,
    @Param('reference', { schema: referenceSchema }) reference: string,
  ): Promise<void> {
    return this.bookings.cancelRequest(user._id, reference);
  }

  @Post('bookings/:code/reschedule')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ask for another day' })
  reschedule(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: rescheduleSchema }) { date }: Reschedule,
  ): Promise<void> {
    return this.bookings.reschedule(user._id, code, date);
  }

  @Post('bookings/:code/accept-time')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Accept the other time the place offered' })
  acceptTime(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: slotSchema }) { slotAt }: Slot,
  ): Promise<void> {
    return this.bookings.acceptTime(user._id, code, new Date(slotAt));
  }

  @Post('bookings/:code/feedback')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Did the visit happen, and did the price match?' })
  feedback(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: bookingFeedbackSchema }) feedback: BookingFeedback,
  ): Promise<void> {
    return this.bookings.giveFeedback(user._id, code, feedback);
  }

  @Post('bookings/:code/review')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Rate a completed visit, once' })
  review(
    @CurrentUser() user: UserDocument,
    @Param('code', { schema: bookingCodeSchema }) code: string,
    @Body({ schema: reviewSchema }) review: Review,
  ): Promise<void> {
    return this.bookings.review(user._id, code, review);
  }
}
