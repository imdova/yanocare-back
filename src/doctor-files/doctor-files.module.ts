import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Appointment,
  AppointmentSchema,
} from '../appointments/appointment.schema.js';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { DoctorsModule } from '../doctors/doctors.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { DoctorFilesController } from './doctor-files.controller.js';
import { DoctorFilesService } from './doctor-files.service.js';

/** The file of each doctor, from the licence to the last change. */
@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    DoctorsModule,
    LabScanRequestsModule,
    ReviewsModule,
    MongooseModule.forFeature([
      { name: Appointment.name, schema: AppointmentSchema },
    ]),
  ],
  controllers: [DoctorFilesController],
  providers: [DoctorFilesService],
})
export class DoctorFilesModule {}
