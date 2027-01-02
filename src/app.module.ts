import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdministrationModule } from './administration/administration.module.js';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { ArticlesModule } from './articles/articles.module.js';
import { AreasModule } from './areas/areas.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CampaignsModule } from './campaigns/campaigns.module.js';
import { CareServicesModule } from './care-services/care-services.module.js';
import { CatalogueAdminModule } from './catalogue-admin/catalogue-admin.module.js';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { envSchema } from './config/env.schema.js';
import { DoctorQuestionsModule } from './doctor-questions/doctor-questions.module.js';
import { EnquiriesModule } from './enquiries/enquiries.module.js';
import { HealthModule } from './health/health.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { RateLimitModule } from './infrastructure/rate-limit/rate-limit.module.js';
import { LabScanRequestsModule } from './lab-scan-requests/lab-scan-requests.module.js';
import { OffersModule } from './offers/offers.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { AccountModule } from './account/account.module.js';
import { PatientFilesModule } from './patient-files/patient-files.module.js';
import { DoctorFilesModule } from './doctor-files/doctor-files.module.js';
import { PlaceFilesModule } from './place-files/place-files.module.js';
import { PlaceManagementModule } from './place-management/place-management.module.js';
import { InsurersModule } from './insurers/insurers.module.js';
import { PlacesModule } from './places/places.module.js';
import { MedicineOrdersModule } from './medicine-orders/medicine-orders.module.js';
import { PricesModule } from './prices/prices.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { SafetyQuestionsModule } from './safety-questions/safety-questions.module.js';
import { RemindersModule } from './reminders/reminders.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ServiceInterestsModule } from './service-interests/service-interests.module.js';
import { StaffHomeModule } from './staff-home/staff-home.module.js';
import { VisitBoardModule } from './visit-board/visit-board.module.js';
import { WrittenQuotesModule } from './written-quotes/written-quotes.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    DatabaseModule,
    RateLimitModule,
    HealthModule,
    AreasModule,
    CareServicesModule,
    ServiceInterestsModule,
    AuthModule,
    CatalogueModule,
    CatalogueAdminModule,
    LabScanRequestsModule,
    OffersModule,
    SafetyQuestionsModule,
    BookingsModule,
    OperationsModule,
    AdministrationModule,
    EnquiriesModule,
    PricesModule,
    PlacesModule,
    InsurersModule,
    PatientFilesModule,
    DoctorFilesModule,
    PlaceFilesModule,
    PlaceManagementModule,
    ReportsModule,
    CampaignsModule,
    ReviewsModule,
    AccountModule,
    AppointmentsModule,
    MedicineOrdersModule,
    WrittenQuotesModule,
    DoctorQuestionsModule,
    ArticlesModule,
    RemindersModule,
    StaffHomeModule,
    VisitBoardModule,
  ],
})
export class AppModule {}
