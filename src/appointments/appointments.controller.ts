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
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import {
  bookingFeedbackSchema,
  reviewSchema,
  type BookingFeedback,
  type Review,
} from '../bookings/bookings.schemas.js';
import { DoctorsService } from '../doctors/doctors.service.js';
import {
  toAppointmentResponse,
  type AppointmentResponse,
} from './appointment.response.js';
import type { AppointmentDocument } from './appointment.schema.js';
import {
  appointmentCodeSchema,
  createAppointmentSchema,
  moveSchema,
  type CreateAppointment,
  type Move,
} from './appointments.schemas.js';
import { AppointmentsService } from './appointments.service.js';

@Controller('appointments')
@UseGuards(SessionGuard)
export class AppointmentsController {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly doctors: DoctorsService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ask for a time with a doctor' })
  async book(
    @CurrentUser() user: UserDocument,
    @Body({ schema: createAppointmentSchema }) input: CreateAppointment,
  ): Promise<AppointmentResponse> {
    const saved = await this.appointments.book(user._id, input);
    return (await this.toResponses([saved]))[0];
  }

  @Get()
  @ApiOperation({ summary: 'My appointments, newest first' })
  async list(
    @CurrentUser() user: UserDocument,
  ): Promise<AppointmentResponse[]> {
    return this.toResponses(await this.appointments.list(user._id));
  }

  @Get(':code')
  @ApiOperation({ summary: 'One of my appointments' })
  async get(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
  ): Promise<AppointmentResponse> {
    const row = await this.appointments.get({ userId, code });
    return (await this.toResponses([row]))[0];
  }

  @Post(':code/reschedule')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Choose another free time' })
  reschedule(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
    @Body({ schema: moveSchema }) { slotAt }: Move,
  ): Promise<void> {
    return this.appointments.reschedule({ userId, code }, new Date(slotAt));
  }

  @Post(':code/accept-time')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Accept the other time the clinic offered' })
  acceptTime(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
    @Body({ schema: moveSchema }) { slotAt }: Move,
  ): Promise<void> {
    return this.appointments.acceptTime({ userId, code }, new Date(slotAt));
  }

  @Post(':code/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel my appointment' })
  cancel(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
  ): Promise<void> {
    return this.appointments.cancel({ userId, code });
  }

  @Post(':code/feedback')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Did it happen, and did the price match?' })
  feedback(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
    @Body({ schema: bookingFeedbackSchema }) feedback: BookingFeedback,
  ): Promise<void> {
    return this.appointments.giveFeedback({ userId, code }, feedback);
  }

  @Post(':code/review')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Rate a completed appointment, once' })
  review(
    @CurrentUser() { _id: userId }: UserDocument,
    @Param('code', { schema: appointmentCodeSchema }) code: string,
    @Body({ schema: reviewSchema }) review: Review,
  ): Promise<void> {
    return this.appointments.review({ userId, code }, review);
  }

  private async toResponses(
    rows: AppointmentDocument[],
  ): Promise<AppointmentResponse[]> {
    const places = await this.doctors.load({
      _id: { $in: rows.map(({ practiceId }) => practiceId) },
    });
    return rows.map((row) =>
      toAppointmentResponse(
        row,
        places.find(({ practice }) => practice._id.equals(row.practiceId)),
      ),
    );
  }
}
