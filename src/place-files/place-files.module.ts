import { Module } from '@nestjs/common';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { PlaceFilesController } from './place-files.controller.js';
import { PlaceFilesService } from './place-files.service.js';
import { PlacePapersService } from './place-papers.service.js';

/** The file of each place, from its licence to its last change. */
@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    LabScanRequestsModule,
    ProvidersModule,
  ],
  controllers: [PlaceFilesController],
  providers: [PlaceFilesService, PlacePapersService],
})
export class PlaceFilesModule {}
