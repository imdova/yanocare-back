import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { Booking, BookingSchema } from '../bookings/booking.schema.js';
import {
  LabScanRequest,
  LabScanRequestSchema,
} from '../lab-scan-requests/lab-scan-request.schema.js';
import {
  StatusEvent,
  StatusEventSchema,
} from '../lab-scan-requests/status-event.schema.js';
import { Quote, QuoteSchema } from '../offers/quote.schema.js';
import { AdvertNumbersService } from './advert-numbers.service.js';
import { PlaceNumbersService } from './place-numbers.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { RequestFactsService } from './request-facts.service.js';
import { ServiceNumbersService } from './service-numbers.service.js';

@Module({
  imports: [
    AreasModule,
    AuthModule,
    MongooseModule.forFeature([
      { name: LabScanRequest.name, schema: LabScanRequestSchema },
      { name: StatusEvent.name, schema: StatusEventSchema },
      { name: Quote.name, schema: QuoteSchema },
      { name: Booking.name, schema: BookingSchema },
    ]),
  ],
  controllers: [ReportsController],
  providers: [
    ReportsService,
    RequestFactsService,
    AdvertNumbersService,
    PlaceNumbersService,
    ServiceNumbersService,
  ],
  exports: [ReportsService, AdvertNumbersService],
})
export class ReportsModule {}
