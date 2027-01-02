import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { EnquiriesModule } from '../enquiries/enquiries.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { ServiceInterestsModule } from '../service-interests/service-interests.module.js';
import { AccountController } from './account.controller.js';
import { PeopleService } from './people.service.js';
import { SentService } from './sent.service.js';
import { AccountService } from './account.service.js';

@Module({
  imports: [
    AuditModule,
    AuthModule,
    BookingsModule,
    EnquiriesModule,
    LabScanRequestsModule,
    PersonalDataModule,
    ServiceInterestsModule,
  ],
  controllers: [AccountController],
  providers: [AccountService, PeopleService, SentService],
})
export class AccountModule {}
