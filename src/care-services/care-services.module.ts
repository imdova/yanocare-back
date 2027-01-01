import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import {
  AreaServiceState,
  AreaServiceStateSchema,
} from './area-service-state.schema.js';
import { CareService, CareServiceSchema } from './care-service.schema.js';
import { CareServicesController } from './care-services.controller.js';
import { CareServicesRepository } from './care-services.repository.js';
import { CareServicesService } from './care-services.service.js';

@Module({
  imports: [
    AreasModule,
    MongooseModule.forFeature([
      { name: CareService.name, schema: CareServiceSchema },
      { name: AreaServiceState.name, schema: AreaServiceStateSchema },
    ]),
  ],
  controllers: [CareServicesController],
  providers: [CareServicesService, CareServicesRepository],
  exports: [CareServicesService],
})
export class CareServicesModule {}
