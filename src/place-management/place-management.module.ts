import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PricesModule } from '../prices/prices.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { OwnPlaceService } from './own-place.service.js';
import { PlaceManagementController } from './place-management.controller.js';
import { PlacePeopleController } from './place-people.controller.js';

@Module({
  imports: [AuditModule, AuthModule, PricesModule, ProvidersModule],
  controllers: [PlaceManagementController, PlacePeopleController],
  providers: [OwnPlaceService],
})
export class PlaceManagementModule {}
