import { Module } from '@nestjs/common';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { AdministrationController } from './administration.controller.js';
import { SettingsController } from './settings.controller.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    CareServicesModule,
    ProvidersModule,
  ],
  controllers: [AdministrationController, SettingsController],
})
export class AdministrationModule {}
