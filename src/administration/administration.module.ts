import { Module } from '@nestjs/common';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { AdministrationController } from './administration.controller.js';
import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { AuditTrailService } from './audit-trail.service.js';
import { PlatformOverviewService } from './platform-overview.service.js';
import { SettingsController } from './settings.controller.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    CareServicesModule,
    ProvidersModule,
    TeamRulesModule,
  ],
  controllers: [AdministrationController, SettingsController],
  providers: [AuditTrailService, PlatformOverviewService],
})
export class AdministrationModule {}
