import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { FilesModule } from '../infrastructure/files/files.module.js';
import { Attachment, AttachmentSchema } from './attachment.schema.js';
import { Consent, ConsentSchema } from './consent.schema.js';
import {
  LabScanRequest,
  LabScanRequestSchema,
} from './lab-scan-request.schema.js';
import { LabScanRequestsController } from './lab-scan-requests.controller.js';
import { LabScanRequestsRepository } from './lab-scan-requests.repository.js';
import { LabScanRequestsService } from './lab-scan-requests.service.js';
import { Patient, PatientSchema } from './patient.schema.js';
import { RequestsToPrice } from './requests-to-price.js';
import { PrivateUploads } from './private-uploads.js';
import { PatientRecords } from './patient-records.js';
import { RequestReviewService } from './request-review.service.js';
import { RequestWorkflow } from './request-workflow.js';
import { RequestedItemsService } from './requested-items.service.js';
import { StatusEvent, StatusEventSchema } from './status-event.schema.js';

@Module({
  imports: [
    AreasModule,
    AuthModule,
    CareServicesModule,
    CatalogueModule,
    FilesModule,
    MongooseModule.forFeature([
      { name: LabScanRequest.name, schema: LabScanRequestSchema },
      { name: Patient.name, schema: PatientSchema },
      { name: Consent.name, schema: ConsentSchema },
      { name: Attachment.name, schema: AttachmentSchema },
      { name: StatusEvent.name, schema: StatusEventSchema },
    ]),
  ],
  controllers: [LabScanRequestsController],
  providers: [
    RequestsToPrice,
    LabScanRequestsService,
    LabScanRequestsRepository,
    PatientRecords,
    PrivateUploads,
    RequestedItemsService,
    RequestReviewService,
    RequestWorkflow,
  ],
  exports: [
    RequestsToPrice,
    LabScanRequestsRepository,
    PatientRecords,
    PrivateUploads,
    LabScanRequestsService,
    RequestReviewService,
    RequestWorkflow,
  ],
})
export class LabScanRequestsModule {}
