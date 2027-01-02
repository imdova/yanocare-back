import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AppModule } from '../app.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { Area, AreaSchema } from '../areas/area.schema.js';
import {
  CareService,
  CareServiceSchema,
} from '../care-services/care-service.schema.js';
import {
  CatalogueItem,
  CatalogueItemSchema,
} from '../catalogue/catalogue-item.schema.js';
import {
  SafetyQuestionSet,
  SafetyQuestionSetSchema,
} from '../safety-questions/safety-question-set.schema.js';
import { SeedService } from './seed.service.js';

/** Imports the whole app so every collection's indexes are known. */
@Module({
  imports: [
    AppModule,
    AuthModule,
    MongooseModule.forFeature([
      { name: Area.name, schema: AreaSchema },
      { name: CareService.name, schema: CareServiceSchema },
      { name: CatalogueItem.name, schema: CatalogueItemSchema },
      { name: SafetyQuestionSet.name, schema: SafetyQuestionSetSchema },
    ]),
  ],
  providers: [SeedService],
})
export class SeedModule {}
