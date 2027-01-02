import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuthModule } from '../auth/auth.module.js';
import {
  EnquiriesController,
  StaffEnquiriesController,
} from './enquiries.controller.js';
import { EnquiriesService } from './enquiries.service.js';
import { EnquiryDeskService } from './enquiry-desk.service.js';
import { Enquiry, EnquirySchema } from './enquiry.schema.js';

@Module({
  imports: [
    TeamRulesModule,
    AreasModule,
    AuthModule,
    MongooseModule.forFeature([{ name: Enquiry.name, schema: EnquirySchema }]),
  ],
  controllers: [EnquiriesController, StaffEnquiriesController],
  providers: [EnquiriesService, EnquiryDeskService],
  exports: [EnquiriesService],
})
export class EnquiriesModule {}
