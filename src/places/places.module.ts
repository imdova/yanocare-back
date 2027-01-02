import { Module } from '@nestjs/common';
import { AreasModule } from '../areas/areas.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { PricesModule } from '../prices/prices.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { PlacesController } from './places.controller.js';

@Module({
  imports: [AreasModule, BookingsModule, PricesModule, ProvidersModule],
  controllers: [PlacesController],
})
export class PlacesModule {}
