import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { Branch, BranchSchema } from './branch.schema.js';
import { PlacesController } from './places.controller.js';
import { Provider, ProviderSchema } from './provider.schema.js';
import { ProvidersService } from './providers.service.js';

@Module({
  imports: [
    AreasModule,
    MongooseModule.forFeature([
      { name: Provider.name, schema: ProviderSchema },
      { name: Branch.name, schema: BranchSchema },
    ]),
  ],
  controllers: [PlacesController],
  providers: [ProvidersService],
  exports: [ProvidersService],
})
export class ProvidersModule {}
