import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { Doctor, DoctorSchema } from './doctor.schema.js';
import { DoctorsAdminController } from './doctors-admin.controller.js';
import { DoctorsService } from './doctors.service.js';
import { Practice, PracticeSchema } from './practice.schema.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    ProvidersModule,
    MongooseModule.forFeature([
      { name: Doctor.name, schema: DoctorSchema },
      { name: Practice.name, schema: PracticeSchema },
    ]),
  ],
  controllers: [DoctorsAdminController],
  providers: [DoctorsService],
  exports: [DoctorsService],
})
export class DoctorsModule {}
