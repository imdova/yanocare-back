import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { OfferBuilder } from './offer-builder.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';
import { SafetyQuestionsModule } from '../safety-questions/safety-questions.module.js';
import { Quote, QuoteSchema } from './quote.schema.js';

@Module({
  imports: [
    AuthModule,
    BookingsModule,
    LabScanRequestsModule,
    NotificationsModule,
    ProvidersModule,
    SafetyQuestionsModule,
    MongooseModule.forFeature([{ name: Quote.name, schema: QuoteSchema }]),
  ],
  controllers: [OffersController],
  providers: [OffersService, OfferBuilder],
  exports: [OffersService],
})
export class OffersModule {}
