import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CatalogueItem, CatalogueItemSchema } from './catalogue-item.schema.js';
import { CatalogueController } from './catalogue.controller.js';
import { CatalogueService } from './catalogue.service.js';
import { EmptySearch, EmptySearchSchema } from './empty-search.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CatalogueItem.name, schema: CatalogueItemSchema },
      { name: EmptySearch.name, schema: EmptySearchSchema },
    ]),
  ],
  controllers: [CatalogueController],
  providers: [CatalogueService],
  exports: [CatalogueService],
})
export class CatalogueModule {}
