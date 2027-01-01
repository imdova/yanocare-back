import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import {
  ServiceInterest,
  ServiceInterestSchema,
} from './service-interest.schema.js';
import { InterestFollowUpService } from './interest-follow-up.service.js';
import { ServiceInterestsController } from './service-interests.controller.js';
import { ServiceInterestsRepository } from './service-interests.repository.js';
import { ServiceInterestsService } from './service-interests.service.js';
import { StaffInterestsController } from './staff-interests.controller.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    CareServicesModule,
    MongooseModule.forFeature([
      { name: ServiceInterest.name, schema: ServiceInterestSchema },
    ]),
  ],
  controllers: [ServiceInterestsController, StaffInterestsController],
  providers: [
    ServiceInterestsService,
    InterestFollowUpService,
    ServiceInterestsRepository,
  ],
  exports: [ServiceInterestsRepository],
})
export class ServiceInterestsModule {}
