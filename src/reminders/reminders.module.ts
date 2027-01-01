import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import {
  Appointment,
  AppointmentSchema,
} from '../appointments/appointment.schema.js';
import { Booking, BookingSchema } from '../bookings/booking.schema.js';
import {
  LabScanRequest,
  LabScanRequestSchema,
} from '../lab-scan-requests/lab-scan-request.schema.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RemindersService } from './reminders.service.js';

@Module({
  imports: [
    NotificationsModule,
    ScheduleModule.forRoot(),
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: LabScanRequest.name, schema: LabScanRequestSchema },
      { name: Appointment.name, schema: AppointmentSchema },
    ]),
  ],
  providers: [RemindersService],
})
export class RemindersModule {}
