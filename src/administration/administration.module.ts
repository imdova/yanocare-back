import { Module } from '@nestjs/common';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { AdministrationController } from './administration.controller.js';

@Module({
  imports: [AreasModule, AuditModule, AuthModule, ProvidersModule],
  controllers: [AdministrationController],
})
export class AdministrationModule {}
