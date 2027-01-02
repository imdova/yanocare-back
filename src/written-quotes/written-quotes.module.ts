import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { QuoteDeskController } from './quote-desk.controller.js';
import { QuoteDeskService } from './quote-desk.service.js';
import { QuoteRequest, QuoteRequestSchema } from './quote-request.schema.js';
import { QuoteRequestsController } from './written-quotes.controller.js';
import { WrittenQuotesService } from './written-quotes.service.js';

@Module({
  imports: [
    TeamRulesModule,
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
  controllers: [QuoteRequestsController, QuoteDeskController],
  providers: [WrittenQuotesService, QuoteDeskService],
})
export class WrittenQuotesModule {}
