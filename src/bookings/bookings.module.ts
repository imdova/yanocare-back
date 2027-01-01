import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Booking, BookingSchema } from './booking.schema.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsRepository } from './bookings.repository.js';
import { BookingsService } from './bookings.service.js';

@Module({
  imports: [
    AuthModule,
    LabScanRequestsModule,
    NotificationsModule,
    MongooseModule.forFeature([{ name: Booking.name, schema: BookingSchema }]),
  ],
  controllers: [BookingsController],
  providers: [BookingsService, BookingsRepository],
  exports: [BookingsService, BookingsRepository],
})
export class BookingsModule {}
