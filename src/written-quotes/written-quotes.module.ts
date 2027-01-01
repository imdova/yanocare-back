import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { QuoteRequest, QuoteRequestSchema } from './quote-request.schema.js';
import {
  QuoteRequestsController,
  StaffQuoteRequestsController,
} from './written-quotes.controller.js';
import { WrittenQuotesService } from './written-quotes.service.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    CareServicesModule,
    LabScanRequestsModule,
    NotificationsModule,
    PersonalDataModule,
    MongooseModule.forFeature([
      { name: QuoteRequest.name, schema: QuoteRequestSchema },
    ]),
  ],
  controllers: [QuoteRequestsController, StaffQuoteRequestsController],
  providers: [WrittenQuotesService],
})
export class WrittenQuotesModule {}
