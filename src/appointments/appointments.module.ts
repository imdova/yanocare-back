import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { DoctorsModule } from '../doctors/doctors.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { Appointment, AppointmentSchema } from './appointment.schema.js';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsRepository } from './appointments.repository.js';
import { AppointmentsService } from './appointments.service.js';
import { ClinicController } from './clinic.controller.js';
import { ClinicService } from './clinic.service.js';
import { DoctorSearchService } from './doctor-search.service.js';
import { DoctorsController } from './doctors.controller.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    CareServicesModule,
    DoctorsModule,
    FinanceModule,
    LabScanRequestsModule,
    NotificationsModule,
    PersonalDataModule,
    MongooseModule.forFeature([
      { name: Appointment.name, schema: AppointmentSchema },
    ]),
  ],
  controllers: [DoctorsController, AppointmentsController, ClinicController],
  providers: [
    AppointmentsRepository,
    AppointmentsService,
    ClinicService,
    DoctorSearchService,
  ],
})
export class AppointmentsModule {}
