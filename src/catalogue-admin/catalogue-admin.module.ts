import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogueModule } from '../catalogue/catalogue.module.js';
import { PricesModule } from '../prices/prices.module.js';
import { CatalogueAdminController } from './catalogue-admin.controller.js';

@Module({
  imports: [AuditModule, AuthModule, CatalogueModule, PricesModule],
  controllers: [CatalogueAdminController],
})
export class CatalogueAdminModule {}
