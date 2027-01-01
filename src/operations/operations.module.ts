import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OffersModule } from '../offers/offers.module.js';
import { OperationsController } from './operations.controller.js';

@Module({
  imports: [
    AuthModule,
    BookingsModule,
    LabScanRequestsModule,
    NotificationsModule,
    OffersModule,
  ],
  controllers: [OperationsController],
})
export class OperationsModule {}
