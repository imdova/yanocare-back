import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogueItem, CatalogueItemSchema } from './catalogue-item.schema.js';
import { CatalogueAdminController } from './catalogue-admin.controller.js';
import { CatalogueController } from './catalogue.controller.js';
import { CatalogueService } from './catalogue.service.js';
import { EmptySearch, EmptySearchSchema } from './empty-search.schema.js';

@Module({
  imports: [
    AuditModule,
    AuthModule,
    MongooseModule.forFeature([
      { name: CatalogueItem.name, schema: CatalogueItemSchema },
      { name: EmptySearch.name, schema: EmptySearchSchema },
    ]),
  ],
  controllers: [CatalogueController, CatalogueAdminController],
  providers: [CatalogueService],
  exports: [CatalogueService],
})
export class CatalogueModule {}
