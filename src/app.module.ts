import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdministrationModule } from './administration/administration.module.js';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { AreasModule } from './areas/areas.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CareServicesModule } from './care-services/care-services.module.js';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { envSchema } from './config/env.schema.js';
import { EnquiriesModule } from './enquiries/enquiries.module.js';
import { HealthModule } from './health/health.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { RateLimitModule } from './infrastructure/rate-limit/rate-limit.module.js';
import { LabScanRequestsModule } from './lab-scan-requests/lab-scan-requests.module.js';
import { OffersModule } from './offers/offers.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { AccountModule } from './account/account.module.js';
import { PlacesModule } from './places/places.module.js';
import { PricesModule } from './prices/prices.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ServiceInterestsModule } from './service-interests/service-interests.module.js';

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
    LabScanRequestsModule,
    OffersModule,
    BookingsModule,
    OperationsModule,
    AdministrationModule,
    EnquiriesModule,
    PricesModule,
    PlacesModule,
    ReportsModule,
    AccountModule,
    AppointmentsModule,
  ],
})
export class AppModule {}
