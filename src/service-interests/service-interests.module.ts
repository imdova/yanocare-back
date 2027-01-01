import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import {
  ServiceInterest,
  ServiceInterestSchema,
} from './service-interest.schema.js';
import { ServiceInterestsController } from './service-interests.controller.js';
import { ServiceInterestsRepository } from './service-interests.repository.js';
import { ServiceInterestsService } from './service-interests.service.js';

@Module({
  imports: [
    AreasModule,
    CareServicesModule,
    MongooseModule.forFeature([
      { name: ServiceInterest.name, schema: ServiceInterestSchema },
    ]),
  ],
  controllers: [ServiceInterestsController],
  providers: [ServiceInterestsService, ServiceInterestsRepository],
  exports: [ServiceInterestsRepository],
})
export class ServiceInterestsModule {}
