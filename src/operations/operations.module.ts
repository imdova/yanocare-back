import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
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
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { RequestTeamController } from './request-team.controller.js';
import { RequestTeamService } from './request-team.service.js';
import { TeamEvent, TeamEventSchema } from './team-event.schema.js';
import { OperationsController } from './operations.controller.js';

@Module({
  imports: [
    TeamRulesModule,
    AreasModule,
    AuditModule,
    FilesModule,
    ProvidersModule,
    AuthModule,
    BookingsModule,
    LabScanRequestsModule,
    NotificationsModule,
    OffersModule,
    PersonalDataModule,
    MongooseModule.forFeature([
      { name: TeamEvent.name, schema: TeamEventSchema },
    ]),
  ],
  controllers: [OperationsController, RequestTeamController],
  providers: [RequestQueueService, RequestTeamService],
})
export class OperationsModule {}
