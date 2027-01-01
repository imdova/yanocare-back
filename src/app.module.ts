import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AreasModule } from './areas/areas.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CareServicesModule } from './care-services/care-services.module.js';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { envSchema } from './config/env.schema.js';
import { HealthModule } from './health/health.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { RateLimitModule } from './infrastructure/rate-limit/rate-limit.module.js';
import { LabScanRequestsModule } from './lab-scan-requests/lab-scan-requests.module.js';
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
  ],
})
export class AppModule {}
