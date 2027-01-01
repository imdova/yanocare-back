import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { FileView, FileViewSchema } from './file-view.schema.js';
import { FileViewsService } from './file-views.service.js';
import { PatientFilesController } from './patient-files.controller.js';
import { PatientFilesService } from './patient-files.service.js';
import { PatientFinder } from './patient-finder.service.js';

/** One patient's work from every area. It owns only the log of who looked. */
@Module({
  imports: [
    AuditModule,
    AuthModule,
    BookingsModule,
    LabScanRequestsModule,
    PersonalDataModule,
    MongooseModule.forFeature([
      { name: FileView.name, schema: FileViewSchema },
    ]),
  ],
  controllers: [PatientFilesController],
  providers: [FileViewsService, PatientFilesService, PatientFinder],
})
export class PatientFilesModule {}
