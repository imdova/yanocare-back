import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { OffersModule } from '../offers/offers.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { BranchPrice, BranchPriceSchema } from './branch-price.schema.js';
import { PriceBoardService } from './price-board.service.js';
import { PriceListOffersService } from './price-list-offers.service.js';
import {
  ItemPricesController,
  PackagesController,
  PricesController,
} from './prices.controller.js';
import { PricesService } from './prices.service.js';

@Module({
  imports: [
    AreasModule,
    AuditModule,
    AuthModule,
    BookingsModule,
    CatalogueModule,
    LabScanRequestsModule,
    OffersModule,
    ProvidersModule,
    MongooseModule.forFeature([
      { name: BranchPrice.name, schema: BranchPriceSchema },
    ]),
  ],
  controllers: [ItemPricesController, PackagesController, PricesController],
  providers: [PricesService, PriceBoardService, PriceListOffersService],
  exports: [PricesService, PriceBoardService],
})
export class PricesModule {}
