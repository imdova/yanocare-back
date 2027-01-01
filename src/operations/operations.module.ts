import { Module } from '@nestjs/common';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { FilesModule } from '../infrastructure/files/files.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { RequestQueueService } from './request-queue.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OffersModule } from '../offers/offers.module.js';
import { OperationsController } from './operations.controller.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    FilesModule,
    ProvidersModule,
    AuthModule,
    BookingsModule,
    LabScanRequestsModule,
    NotificationsModule,
    OffersModule,
  ],
  controllers: [OperationsController],
  providers: [RequestQueueService],
})
export class OperationsModule {}
